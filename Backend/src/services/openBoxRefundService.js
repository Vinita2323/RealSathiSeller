import mongoose from 'mongoose';
import OpenBoxInspection from '../models/OpenBoxInspection.model.js';
import Order from '../models/Order.model.js';
import RefundRequest from '../models/RefundRequest.model.js';
import PlatformLedger from '../models/PlatformLedger.model.js';
import { getRazorpayInstance } from '../config/razorpay.js';
import { creditUserWallet } from '../utils/userWalletHelper.js';
import { createUserOrderNotification } from '../utils/userNotificationHelper.js';
import { sendNotificationToUser } from '../utils/pushNotificationHelper.js';

// A PROCESSING claim without a gateway refund id older than this belongs to a crashed or timed-out attempt
const STALE_MS = 2 * 60 * 1000;

const log = (event, note = '') => ({ event, actor: 'System', note, at: new Date() });

// An inspection can have two independent refunds: rejected products, and missing products after approval
export const REFUND_PARTS = ['refund', 'missingRefund'];
export const openBoxRefundId = (inspection, part = 'refund') => `OBR-${inspection._id}${part === 'missingRefund' ? '-M' : ''}`;

/** One status for the order: the least finished of both refunds and of an undecided claim. */
export const overallRefundStatus = (inspection) => {
  const states = REFUND_PARTS.map((part) => inspection[part]?.status);
  if (inspection.missingClaim?.status === 'PENDING') states.push('PENDING');
  return ['FAILED', 'PROCESSING', 'PENDING', 'COMPLETED'].find((state) => states.includes(state)) || 'NOT_REQUIRED';
};
export const ORDER_REFUND_STATUS = { PENDING: 'Pending', PROCESSING: 'Initiated', COMPLETED: 'Completed', FAILED: 'Failed' };

// Mirrors the refund into the records the finance screens already read
const syncRefundRecords = async (inspection, part, session = null) => {
  const refund = inspection[part];
  const refundStatus = { PENDING: 'REQUESTED', PROCESSING: 'PROCESSING', COMPLETED: 'COMPLETED', FAILED: 'FAILED' }[refund.status];
  if (!refundStatus) return;
  const order = await Order.findById(inspection.order).select('shippingAddress').session(session).lean();
  await RefundRequest.findOneAndUpdate(
    { refundId: openBoxRefundId(inspection, part) },
    {
      $set: {
        status: refundStatus,
        gatewayRefundId: refund.gatewayRefundId,
        rejectionReason: refund.lastError,
        ...(refund.status === 'COMPLETED' ? { processedAt: refund.completedAt } : {}),
      },
      $setOnInsert: {
        orderId: inspection.orderId,
        order: inspection.order,
        userId: inspection.user,
        userName: order?.shippingAddress?.fullName || '',
        userPhone: order?.shippingAddress?.phone || '',
        amount: refund.amount,
        reason: part === 'missingRefund' ? 'Open box: missing product (approved)' : 'Open box return at delivery',
        paymentMethod: inspection.paymentMethod,
        paymentReference: refund.gatewayPaymentId,
        source: 'OPEN_BOX',
      },
    },
    { upsert: true, session }
  );
};

export const syncOrder = (inspection, session = null) => {
  const status = overallRefundStatus(inspection);
  return Order.updateOne(
    { _id: inspection.order },
    {
      $set: {
        'openBox.refundStatus': status,
        ...(inspection.isFullReturn && inspection.status === 'COMPLETED'
          ? { refundStatus: ORDER_REFUND_STATUS[status] || null, ...(status === 'COMPLETED' ? { refundedAt: new Date() } : {}) }
          : {}),
      },
    },
    { session }
  );
};

const notifyRefund = (inspection, type, title, body) => {
  createUserOrderNotification({ userId: inspection.user, orderId: inspection.orderId, order: inspection.order, type }).catch(() => {});
  sendNotificationToUser(inspection.user, { title, body, data: { type: 'open_box_refund', orderId: inspection.orderId, link: '/orders' } }).catch(() => {});
};

// Marks the refund completed exactly once, together with its ledger and wallet entries.
const completeRefund = async (inspectionId, part, { gatewayRefundId = '', creditWallet = false } = {}) => {
  const done = await mongoose.connection.transaction(async (session) => {
    const doc = await OpenBoxInspection.findOneAndUpdate(
      { _id: inspectionId, [`${part}.status`]: creditWallet ? 'PROCESSING' : { $in: ['PENDING', 'PROCESSING', 'FAILED'] } },
      {
        $set: {
          [`${part}.status`]: 'COMPLETED',
          [`${part}.completedAt`]: new Date(),
          [`${part}.lastError`]: '',
          ...(gatewayRefundId ? { [`${part}.gatewayRefundId`]: gatewayRefundId } : {}),
        },
        $push: { history: log('REFUND_COMPLETED', gatewayRefundId) },
      },
      { returnDocument: 'after', session }
    );
    if (!doc) return null;
    if (creditWallet) {
      const credit = await creditUserWallet({
        userId: doc.user,
        amount: doc[part].amount,
        category: 'REFUND',
        orderId: doc.orderId,
        order: doc.order,
        returnId: openBoxRefundId(doc, part),
        description: `Open box refund for order #${doc.orderId}`,
        session,
      });
      if (!credit.success) throw new Error(credit.message);
    }
    await PlatformLedger.create(
      [{
        transactionId: `TXN-LED-${openBoxRefundId(doc, part)}`,
        category: 'REFUND',
        type: 'DEBIT',
        amount: doc[part].amount,
        source: 'PLATFORM_TREASURY',
        destination: 'USER',
        entityType: 'USER',
        entityId: String(doc.user),
        referenceModel: 'Order',
        referenceId: doc.orderId,
        referenceObjId: doc.order,
        status: 'SUCCESS',
        description: `Open box refund for order #${doc.orderId}`,
        metadata: { method: doc[part].method, gatewayRefundId: doc[part].gatewayRefundId },
      }],
      { session }
    );
    await syncRefundRecords(doc, part, session);
    await syncOrder(doc, session);
    return doc;
  });
  if (done) notifyRefund(done, part === 'missingRefund' ? 'ORDER_MISSING_REFUNDED' : 'ORDER_REFUND_COMPLETED', 'Refund completed', `₹${done[part].amount.toFixed(2)} for order #${done.orderId} has been refunded.`);
  return Boolean(done);
};

const failRefund = async (inspectionId, part, reason, failedRefundId = '') => {
  const doc = await OpenBoxInspection.findOneAndUpdate(
    {
      _id: inspectionId,
      [`${part}.status`]: { $in: ['PENDING', 'PROCESSING'] },
      // A late failure of an older attempt must not overwrite a newer attempt
      ...(failedRefundId ? { [`${part}.gatewayRefundId`]: { $in: ['', failedRefundId] } } : {}),
    },
    {
      $set: { [`${part}.status`]: 'FAILED', [`${part}.lastError`]: String(reason).slice(0, 300), [`${part}.gatewayRefundId`]: '' },
      $push: { history: log('REFUND_FAILED', String(reason).slice(0, 300)) },
    },
    { returnDocument: 'after' }
  );
  if (!doc) return false;
  await syncRefundRecords(doc, part);
  await syncOrder(doc);
  notifyRefund(doc, 'ORDER_REFUND_FAILED', 'Refund delayed', `The refund for order #${doc.orderId} could not be completed yet. Our team will retry it.`);
  return true;
};

// Applies what Razorpay reports. Only "processed" counts as completed.
const applyGatewayRefund = async (inspectionId, part, refund) => {
  if (refund.status === 'processed') return completeRefund(inspectionId, part, { gatewayRefundId: refund.id });
  if (refund.status === 'failed') return failRefund(inspectionId, part, 'Razorpay reported the refund as failed', refund.id);
  await OpenBoxInspection.updateOne(
    { _id: inspectionId, [`${part}.status`]: { $in: ['PENDING', 'PROCESSING'] } },
    { $set: { [`${part}.status`]: 'PROCESSING', [`${part}.gatewayRefundId`]: refund.id } }
  );
  return true;
};

const partOf = (refund) => (refund?.notes?.part === 'missingRefund' ? 'missingRefund' : 'refund');
const belongsTo = (refund, inspectionId, part) => refund?.notes?.openBoxInspectionId === String(inspectionId) && partOf(refund) === part;

// A 4xx answer means Razorpay rejected the request. Anything else (timeout, 5xx) may still have created the refund.
const isDefiniteRejection = (err) => err?.statusCode >= 400 && err.statusCode < 500 && ![408, 409, 429].includes(err.statusCode);
const errorText = (err) => err?.error?.description || err?.message || 'Payment gateway error';

const runRazorpay = async (doc, part) => {
  const razorpay = getRazorpayInstance();
  const paymentId = doc[part].gatewayPaymentId;
  if (!paymentId) return failRefund(doc._id, part, 'No captured Razorpay payment is linked to this order');

  // Look for a refund created by an earlier attempt before creating another one
  const existing = await razorpay.payments.fetchMultipleRefund(paymentId, { count: 100 });
  const mine = (existing?.items || []).find((r) => belongsTo(r, doc._id, part) && r.status !== 'failed');
  if (mine) return applyGatewayRefund(doc._id, part, mine);

  let refund;
  try {
    refund = await razorpay.payments.refund(paymentId, {
      amount: Math.round(doc[part].amount * 100),
      speed: 'normal',
      // Razorpay requires receipts to be unique, which also blocks a duplicate of the same attempt
      receipt: `${openBoxRefundId(doc, part)}-${doc[part].attempts}`,
      notes: { openBoxInspectionId: String(doc._id), part, orderId: doc.orderId },
    });
  } catch (err) {
    if (isDefiniteRejection(err)) return failRefund(doc._id, part, errorText(err));
    throw err;
  }
  return applyGatewayRefund(doc._id, part, refund);
};

/**
 * Starts (or resumes) the refund. Safe to call repeatedly and concurrently:
 * the status move to PROCESSING lets only one caller talk to the gateway.
 */
export const processOpenBoxRefund = async (inspectionId, { part = 'refund', retryFailed = false } = {}) => {
  const doc = await OpenBoxInspection.findOneAndUpdate(
    {
      _id: inspectionId,
      $or: [
        { [`${part}.status`]: { $in: retryFailed ? ['PENDING', 'FAILED'] : ['PENDING'] } },
        { [`${part}.status`]: 'PROCESSING', [`${part}.gatewayRefundId`]: '', [`${part}.startedAt`]: { $lt: new Date(Date.now() - STALE_MS) } },
      ],
    },
    {
      $set: { [`${part}.status`]: 'PROCESSING', [`${part}.startedAt`]: new Date(), [`${part}.lastError`]: '' },
      $inc: { [`${part}.attempts`]: 1 },
      $push: { history: log('REFUND_PROCESSING') },
    },
    { returnDocument: 'after' }
  );
  if (!doc) return false;
  await syncRefundRecords(doc, part);
  await syncOrder(doc);
  try {
    if (doc[part].method === 'WALLET') {
      try {
        return await completeRefund(doc._id, part, { creditWallet: true });
      } catch (err) {
        // The transaction was rolled back, so nothing was credited
        await failRefund(doc._id, part, errorText(err));
        return false;
      }
    }
    return await runRazorpay(doc, part);
  } catch (err) {
    // Outcome unknown: stay PROCESSING. The sweep checks with Razorpay before trying again.
    console.error(`[OpenBoxRefund] ${doc.orderId}:`, errorText(err));
    await OpenBoxInspection.updateOne({ _id: doc._id, [`${part}.status`]: 'PROCESSING' }, { $set: { [`${part}.lastError`]: errorText(err).slice(0, 300) } });
    return false;
  }
};

// Razorpay refund.* webhook events
export const handleRefundWebhook = async (refund) => {
  const id = refund?.notes?.openBoxInspectionId;
  if (!refund?.id || !mongoose.Types.ObjectId.isValid(String(id || ''))) return { outcome: 'ignored', reason: 'not_open_box_refund' };
  const part = partOf(refund);
  const doc = await OpenBoxInspection.findById(id).select('refund missingRefund').lean();
  if (!doc) return { outcome: 'ignored', reason: 'unknown_open_box_refund' };
  if (doc[part].gatewayPaymentId !== refund.payment_id || Math.round(doc[part].amount * 100) !== Number(refund.amount)) {
    return { outcome: 'ignored', reason: 'refund_mismatch' };
  }
  const changed = await applyGatewayRefund(id, part, refund);
  return { outcome: changed ? 'processed' : 'ignored', reason: `refund_${refund.status}` };
};

// Background safety net for missed webhooks, crashes and network failures
export const sweepOpenBoxRefunds = async () => {
  for (const part of REFUND_PARTS) {
    const open = await OpenBoxInspection.find({ [`${part}.status`]: { $in: ['PENDING', 'PROCESSING'] } }).sort({ updatedAt: 1 }).limit(50).select(part).lean();
    for (const doc of open) {
      try {
        if (doc[part].status === 'PROCESSING' && doc[part].gatewayRefundId) {
          const refund = await getRazorpayInstance().refunds.fetch(doc[part].gatewayRefundId);
          if (refund?.status && refund.status !== 'pending') await applyGatewayRefund(doc._id, part, refund);
        } else {
          await processOpenBoxRefund(doc._id, { part });
        }
      } catch (err) {
        console.warn('[OpenBoxRefund] sweep:', errorText(err));
      }
    }
  }
};
