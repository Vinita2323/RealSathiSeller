import crypto from 'crypto';
import mongoose from 'mongoose';
import Order from '../models/Order.model.js';
import Product from '../models/Product.model.js';
import Seller from '../models/Seller.model.js';
import Captain from '../models/Captain.model.js';
import CaptainTransaction from '../models/CaptainTransaction.model.js';
import CaptainNotification from '../models/CaptainNotification.model.js';
import CodCashCollection from '../models/CodCashCollection.model.js';
import PlatformLedger from '../models/PlatformLedger.model.js';
import ReturnRequest from '../models/ReturnRequest.model.js';
import SellerNotification from '../models/SellerNotification.model.js';
import OpenBoxInspection, { OPEN_BOX_REASONS } from '../models/OpenBoxInspection.model.js';
import OpenBoxSetting, { needsMissingApproval } from '../models/OpenBoxSetting.model.js';
import { createUserOrderNotification } from '../utils/userNotificationHelper.js';
import { sendNotificationToUser, sendNotificationToCaptain } from '../utils/pushNotificationHelper.js';
import { sanitizeStoreImages as sanitizeImageUrls } from '../utils/storeImages.js';
import { ORDER_REFUND_STATUS, REFUND_PARTS, overallRefundStatus, processOpenBoxRefund, syncOrder } from './openBoxRefundService.js';

export const httpError = (statusCode, message) => Object.assign(new Error(message), { statusCode });
const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const entry = (event, actor, actorId = '', note = '') => ({ event, actor, actorId: String(actorId || ''), note, at: new Date() });
const AFTER = { returnDocument: 'after' };
const isCod = (method) => String(method || '').toUpperCase() === 'COD';
const txnId = (prefix) => `${prefix}-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

export const OPEN_BOX_PENDING_MESSAGE =
  'This is an open box order. It can only be completed after the customer has checked the products.';

/** True while an order must still be finished through the open box flow. */
export const needsOpenBox = (order) => Boolean(order?.openBox?.enabled) && order.openBox.status !== 'COMPLETED';

/** Seller-side changes are locked once the captain has reached the customer. */
export const openBoxStarted = (order) => Boolean(order?.openBox?.enabled) && !['', 'NOT_STARTED'].includes(order.openBox.status);

export const findOrder = (id, extra = {}) =>
  Order.findOne({
    ...(/^[a-f0-9]{24}$/i.test(String(id)) ? { $or: [{ _id: id }, { orderId: String(id) }] } : { orderId: String(id) }),
    ...extra,
  });

/**
 * Called while an order is being created: freezes whether it is open box, so changing the setting
 * later never affects orders that already exist.
 */
export const applyOpenBoxSnapshot = async (orderItems) => {
  const settings = await OpenBoxSetting.getSettings();
  if (!settings.enabled) return undefined;
  const products = await Product.find({ _id: { $in: orderItems.map((i) => i.product) } }).select('category').lean();
  const categoryOf = new Map(products.map((p) => [String(p._id), String(p.category || '').trim().toLowerCase()]));
  const excluded = new Set((settings.excludedCategories || []).map((c) => String(c).trim().toLowerCase()));
  for (const item of orderItems) item.openBoxEligible = !excluded.has(categoryOf.get(String(item.product)));
  if (!orderItems.some((i) => i.openBoxEligible)) return undefined;
  return { enabled: true, status: 'NOT_STARTED', refundFeesOnFullReturn: settings.refundFeesOnFullReturn !== false, missingClaimMode: settings.missingClaimMode || 'ADMIN_APPROVAL' };
};

/** Discounts are already inside the item price (order.discount is MRP minus price), so only tax is added on top. */
export const calculateAmounts = (order, items, refundFeesOnFullReturn, missingClaimMode = 'AUTO') => {
  const taxRate = order.itemsTotal > 0 ? Number(order.gst || 0) / order.itemsTotal : 0;
  let rejectedItemsTotal = 0;
  for (const item of items) {
    item.refundAmount = round2(item.price * item.rejectedQty * (1 + taxRate));
    rejectedItemsTotal = round2(rejectedItemsTotal + item.refundAmount);
  }
  const isFullReturn = items.every((i) => i.rejectedQty === i.quantity);
  const fees = Number(order.shippingFee || 0) + Number(order.codCharge || 0);
  const fees_ = isFullReturn && refundFeesOnFullReturn ? round2(fees) : 0;
  const total = Math.min(round2(rejectedItemsTotal + fees_), round2(order.grandTotal));

  // Missing units wait for approval. The order is only truly a full return if they really are missing,
  // so in that case the fees wait together with the claim.
  const missing = needsMissingApproval(missingClaimMode) ? items.filter((i) => i.rejectedQty > 0 && i.reason === 'MISSING') : [];
  const feesHeld = missing.length ? fees_ : 0;
  const held = missing.length ? Math.min(round2(missing.reduce((sum, i) => sum + i.refundAmount, 0) + feesHeld), total) : 0;
  const reversedTotal = round2(total - held);
  return {
    amounts: { rejectedItemsTotal, isFullReturn, feesReversed: round2(fees_ - feesHeld), reversedTotal, payable: round2(order.grandTotal - reversedTotal) },
    missingClaim: { status: missing.length ? 'PENDING' : 'NONE', amount: held, feesHeld },
  };
};

const notifyUser = (order, type, title, body) => {
  createUserOrderNotification({ userId: order.user, orderId: order.orderId, order: order._id, type }).catch(() => {});
  sendNotificationToUser(order.user, { title, body, data: { type: 'open_box', orderId: order.orderId, link: '/orders' } }).catch(() => {});
};

const notifyCaptain = async (order, title, message) => {
  if (!order.captainId) return;
  await CaptainNotification.create({ captainId: order.captainId, type: 'ALERT', title, message, orderId: order.orderId, order: order._id, icon: 'inventory_2' })
    .catch((err) => console.warn('[OpenBox] captain notification:', err.message));
  sendNotificationToCaptain(order.captainId, { title, body: message, data: { type: 'open_box', orderId: order.orderId, link: '/captain/active-delivery' } }).catch(() => {});
};

const mirrorStatus = (orderId, status, extra = {}, session = null) =>
  Order.updateOne({ _id: orderId }, { $set: { 'openBox.status': status, ...extra } }, { session });

const getInspection = async (orderId) => {
  const doc = await OpenBoxInspection.findOne({ order: orderId });
  if (!doc) throw httpError(409, 'The captain has not marked this order as reached yet');
  return doc;
};

const captainOrder = async (id, captainId) => {
  const order = await findOrder(id, { captainId });
  if (!order) throw httpError(404, 'Order not found or not assigned to you');
  if (!order.openBox?.enabled) throw httpError(400, 'This is not an open box order');
  return order;
};

// ── Captain: reached the customer ───────────────────────────────────────────────────
export const markReached = async (id, captainId) => {
  const order = await captainOrder(id, captainId);
  let doc = await OpenBoxInspection.findOne({ order: order._id });
  if (doc) return doc;
  if (order.orderStatus !== 'Out for Delivery' || !['In Transit', 'Picked Up'].includes(order.captainStatus)) {
    throw httpError(409, 'Collect the package from the store before marking the customer location as reached');
  }
  try {
    doc = await OpenBoxInspection.create({
      order: order._id,
      orderId: order.orderId,
      user: order.user,
      captain: captainId,
      paymentMethod: order.paymentMethod,
      refundFeesOnFullReturn: order.openBox.refundFeesOnFullReturn,
      missingClaimMode: order.openBox.missingClaimMode,
      payable: order.grandTotal,
      reachedAt: new Date(),
      items: order.items.map((i) => ({
        orderItemId: i._id,
        product: i.product,
        name: i.name,
        image: i.image,
        seller: i.seller,
        variantSku: i.variantSku,
        variantTitle: i.variantTitle,
        price: i.price,
        quantity: i.quantity,
        eligible: i.openBoxEligible,
      })),
      history: [entry('REACHED_CUSTOMER', 'Captain', captainId)],
    });
  } catch (err) {
    if (err?.code !== 11000) throw err;
    return getInspection(order._id); // a duplicate request created it first
  }
  await mirrorStatus(order._id, 'AWAITING_CUSTOMER');
  notifyUser(order, 'ORDER_ARRIVED', 'Your order has arrived', 'Your order has arrived. Please check your products before accepting delivery.');
  return doc;
};

// ── Customer decision ─────────────────────────────────────────────────────────────
const conflict = (doc) => httpError(409, doc.status === 'AWAITING_CUSTOMER' ? 'Please try again' : 'A decision has already been submitted for this order');

const acceptInspection = async (order, actor, actorId, note = '') => {
  const now = new Date();
  const doc = await OpenBoxInspection.findOneAndUpdate(
    { order: order._id, status: 'AWAITING_CUSTOMER' },
    { $set: { status: 'ACCEPTED', decidedAt: now, acceptedAt: now, payable: order.grandTotal }, $push: { history: entry('ACCEPTED', actor, actorId, note) } },
    AFTER
  );
  if (!doc) {
    const current = await getInspection(order._id);
    if (['ACCEPTED', 'COMPLETED'].includes(current.status) && !current.hasReturns) return current;
    throw conflict(current);
  }
  await mirrorStatus(order._id, 'ACCEPTED', { 'openBox.acceptedAt': now, 'openBox.payable': doc.payable });
  await notifyCaptain(order, 'Products accepted', `Customer accepted all products of order #${order.orderId}. Verify the OTP to complete delivery.`);
  return doc;
};

export const customerAccept = async (id, userId) => {
  const order = await findOrder(id, { user: userId });
  if (!order) throw httpError(404, 'Order not found');
  return acceptInspection(order, 'Customer', userId);
};

export const customerReturn = async (id, userId, rejections) => {
  const order = await findOrder(id, { user: userId });
  if (!order) throw httpError(404, 'Order not found');
  if (!Array.isArray(rejections) || rejections.length === 0) throw httpError(400, 'Select at least one product to return');

  const doc = await getInspection(order._id);
  const items = doc.items.map((i) => i.toObject());
  const byId = new Map(items.map((i) => [String(i.orderItemId), i]));
  const seen = new Set();
  for (const r of rejections) {
    const key = String(r?.orderItemId || '');
    const item = byId.get(key);
    const qty = Number(r?.quantity);
    if (!item) throw httpError(400, 'A selected product does not belong to this order');
    if (seen.has(key)) throw httpError(400, `"${item.name}" was selected twice`);
    seen.add(key);
    if (!item.eligible) throw httpError(400, `"${item.name}" cannot be returned at delivery`);
    if (!Number.isInteger(qty) || qty < 1 || qty > item.quantity) throw httpError(400, `Choose between 1 and ${item.quantity} for "${item.name}"`);
    if (!OPEN_BOX_REASONS.includes(r.reason)) throw httpError(400, `Select a reason for "${item.name}"`);
    const note = String(r.note || '').trim().slice(0, 300);
    if (r.reason === 'OTHER' && !note) throw httpError(400, `Describe the issue with "${item.name}"`);
    Object.assign(item, { rejectedQty: qty, reason: r.reason, note, images: sanitizeImageUrls(r.images) });
  }

  if (doc.status !== 'AWAITING_CUSTOMER') {
    // Network retry of the same request gets the saved result back; anything else is a conflict
    const same = doc.hasReturns && doc.items.every((saved) => {
      const asked = byId.get(String(saved.orderItemId));
      return seen.has(String(saved.orderItemId)) ? asked.rejectedQty === saved.rejectedQty && asked.reason === saved.reason : saved.rejectedQty === 0;
    });
    if (same) return doc;
    throw conflict(doc);
  }

  const { amounts, missingClaim } = calculateAmounts(order, items, doc.refundFeesOnFullReturn, doc.missingClaimMode);
  const now = new Date();
  const saved = await OpenBoxInspection.findOneAndUpdate(
    { _id: doc._id, status: 'AWAITING_CUSTOMER' },
    {
      $set: { status: 'RETURN_REQUESTED', items, hasReturns: true, decidedAt: now, ...amounts, missingClaim },
      $push: { history: entry('RETURN_REQUESTED', 'Customer', userId, items.filter((i) => i.rejectedQty).map((i) => `${i.name} x${i.rejectedQty} (${i.reason})`).join('; ')) },
    },
    AFTER
  );
  if (!saved) throw conflict(await getInspection(order._id));
  await mirrorStatus(order._id, 'RETURN_REQUESTED', { 'openBox.payable': saved.payable });
  await notifyCaptain(order, 'Products rejected', `Customer is returning products from order #${order.orderId}. Collect them before completing delivery.`);
  return saved;
};

// ── Captain: rejected products collected → refund starts ───────────────────────────
export const captainCollect = async (id, captainId, { proofUrl, missingConfirmed, missingNote } = {}) => {
  const order = await captainOrder(id, captainId);
  const proof = sanitizeImageUrls([proofUrl])[0];
  if (!proof) throw httpError(400, 'Upload a photo of the collected products');

  const current = await getInspection(order._id);
  if (['COLLECTED', 'COMPLETED'].includes(current.status) && current.hasReturns) return current;
  if (current.dispute.status === 'OPEN') throw httpError(409, 'This return is under dispute. Wait for the admin decision.');

  const hasClaim = current.missingClaim.status === 'PENDING';
  if (hasClaim && typeof missingConfirmed !== 'boolean') throw httpError(400, 'Confirm whether the product is really missing');

  const method = String(order.paymentMethod).toUpperCase();
  const refundable = !isCod(method) && order.paymentStatus === 'Paid' && current.reversedTotal > 0;
  const doc = await OpenBoxInspection.findOneAndUpdate(
    { _id: current._id, status: 'RETURN_REQUESTED', 'dispute.status': { $ne: 'OPEN' } },
    {
      $set: {
        status: 'COLLECTED',
        collectedAt: new Date(),
        collectionProofUrl: proof,
        'refund.status': refundable ? 'PENDING' : 'NOT_REQUIRED',
        'refund.method': !refundable ? 'NONE' : method === 'WALLET' ? 'WALLET' : 'RAZORPAY',
        'refund.amount': refundable ? current.reversedTotal : 0,
        'refund.gatewayPaymentId': refundable ? order.razorpay?.paymentId || '' : '',
        // Evidence for the admin. It does not start any refund.
        ...(hasClaim
          ? { 'missingClaim.captainConfirmed': missingConfirmed, 'missingClaim.captainNote': String(missingNote || '').trim().slice(0, 300), 'missingClaim.proofUrl': proof }
          : {}),
      },
      $push: {
        history: {
          $each: [
            entry('COLLECTED', 'Captain', captainId, proof),
            ...(hasClaim ? [entry('MISSING_EVIDENCE', 'Captain', captainId, missingConfirmed ? 'Captain says the product is missing' : 'Captain says the product is not missing')] : []),
          ],
        },
      },
    },
    AFTER
  );
  if (!doc) {
    const latest = await getInspection(order._id);
    if (['COLLECTED', 'COMPLETED'].includes(latest.status) && latest.hasReturns) return latest;
    throw httpError(409, 'There is no return waiting to be collected for this order');
  }
  await mirrorStatus(order._id, 'COLLECTED', { 'openBox.refundStatus': overallRefundStatus(doc) });
  notifyUser(order, 'ORDER_RETURN_COLLECTED', 'Return picked up', `The captain has collected your returned products from order #${order.orderId}.`);
  // The saved PENDING status is the source of truth. If this call is lost the sweep picks it up.
  if (refundable) setImmediate(() => processOpenBoxRefund(doc._id).catch((e) => console.error('[OpenBox] refund:', e.message)));
  return doc;
};

// ── Captain: finish delivery ──────────────────────────────────────────────────────
// Splits the rejected quantities over the seller records of the order
const returnedPerSeller = (notes, items, only = () => true) => {
  const left = items.filter((i) => i.rejectedQty > 0 && only(i)).map((i) => ({ ...i, left: i.rejectedQty }));
  return notes.map((note) => {
    let amount = 0;
    for (const line of note.items) {
      let room = line.quantity;
      for (const item of left) {
        if (!room || !item.left) continue;
        if (String(item.product) !== String(line.product) || (item.variantSku || '') !== (line.variantSku || '')) continue;
        const take = Math.min(room, item.left);
        amount += take * line.price;
        item.left -= take;
        room -= take;
      }
    }
    return round2(Math.min(amount, note.totalAmount));
  });
};

const createReturnLegs = async (order, doc, captainId, session) => {
  for (const item of doc.items) {
    // Missing products were never handed over, so there is nothing to carry back
    if (!item.rejectedQty || item.reason === 'MISSING') continue;
    const product = await Product.findById(item.product).select('sellerId').session(session).lean();
    let seller = product?.sellerId ? await Seller.findById(product.sellerId).session(session).lean() : null;
    if (!seller && item.seller) {
      seller = await Seller.findOne(
        mongoose.Types.ObjectId.isValid(item.seller) ? { _id: item.seller } : { $or: [{ businessName: item.seller }, { ownerName: item.seller }] }
      ).session(session).lean();
    }
    const wl = seller?.warehouseLocation || {};
    const a = order.shippingAddress || {};
    const now = new Date();
    await ReturnRequest.create(
      [{
        returnId: txnId('RET-OB'),
        source: 'OPEN_BOX',
        order: order._id,
        orderId: order.orderId,
        orderItemId: item.orderItemId,
        product: item.product,
        productName: item.name,
        productImage: item.image || '',
        unitPrice: item.price,
        variantId: item.variantSku || null,
        variantTitle: item.variantTitle || '',
        quantity: item.rejectedQty,
        itemTotal: round2(item.price * item.rejectedQty),
        refundAmount: item.refundAmount,
        user: order.user,
        customerName: a.fullName,
        customerPhone: a.phone,
        customerAddress: { fullName: a.fullName, phone: a.phone, addressLine1: a.addressLine1, city: a.city, state: a.state, pincode: a.pincode },
        seller: seller?._id || null,
        sellerName: seller?.businessName || item.seller || 'Store',
        sellerAddress: { storeName: seller?.businessName || item.seller, phone: seller?.phone || '', addressLine1: wl.storeAddress || '', city: wl.city || '', state: wl.state || '', pincode: wl.pincode || '' },
        reason: item.reason,
        customerNotes: item.note,
        customerImages: item.images,
        status: 'PICKED_UP',
        captain: captainId,
        captainStatus: 'Picked Up',
        captainEarnings: 0,
        pickedUpAt: doc.collectedAt,
        returnOtpVerifiedAt: doc.collectedAt,
        pickupProofUrl: doc.collectionProofUrl,
        sellerSettlementAdjusted: true, // the seller is never paid for these units
        timeline: [{ status: 'PICKED_UP', title: 'Rejected at delivery', description: 'Collected by the captain during open box inspection.', timestamp: now, actor: 'Captain' }],
      }],
      { session }
    );
  }
};

/** Pays the sellers for accepted products only. Each seller record locks itself, so it is safe to repeat. */
export const settleSellers = async (doc) => {
  const { processSellerSettlement } = await import('../controllers/orderController.js');
  const notes = await SellerNotification.find({ order: doc.order, status: 'DELIVERED', settlementStatus: 'PENDING', openBoxHeldAmount: { $not: { $gt: 0 } } }).select('_id').lean();
  for (const note of notes) await processSellerSettlement(note._id);
  const left = await SellerNotification.countDocuments({ order: doc.order, status: 'DELIVERED', settlementStatus: 'PENDING' });
  if (!left) await OpenBoxInspection.updateOne({ _id: doc._id }, { $set: { sellersSettled: true } });
};

export const captainComplete = async (id, captainId, proofUrl) => {
  const order = await captainOrder(id, captainId);
  const before = await getInspection(order._id);
  if (before.status === 'COMPLETED') {
    if (!before.sellersSettled) await settleSellers(before);
    return before;
  }
  if (before.status === 'AWAITING_CUSTOMER') throw httpError(409, 'Wait for the customer to check the products');
  if (before.status === 'RETURN_REQUESTED') throw httpError(409, 'Collect the rejected products first');

  // With a full return nothing is handed over, so there is no delivery OTP or delivery photo
  const proof = before.isFullReturn ? before.collectionProofUrl : sanitizeImageUrls([proofUrl])[0];
  if (!before.isFullReturn && !order.deliveryOtpVerified) throw httpError(400, 'Verify the delivery OTP first');
  if (!proof) throw httpError(400, 'Upload a photo of the delivered products');

  const doc = await mongoose.connection.transaction(async (session) => {
    const now = new Date();
    const claimed = await OpenBoxInspection.findOneAndUpdate(
      { _id: before._id, status: { $in: ['ACCEPTED', 'COLLECTED'] } },
      { $set: { status: 'COMPLETED', completedAt: now, captain: captainId }, $push: { history: entry(before.isFullReturn ? 'FULL_RETURN_COMPLETED' : 'DELIVERED', 'Captain', captainId) } },
      { ...AFTER, session }
    );
    if (!claimed) return null;

    const full = claimed.isFullReturn;
    const collectCash = isCod(order.paymentMethod) && claimed.payable > 0;
    const set = {
      orderStatus: full ? 'Returned' : 'Delivered',
      captainStatus: 'Delivered',
      captainDeliveredAt: now,
      proofOfDeliveryUrl: proof,
      'openBox.status': 'COMPLETED',
      'openBox.payable': claimed.payable,
      'openBox.refundStatus': overallRefundStatus(claimed),
      ...(full ? { returnStatus: 'Completed', returnReason: 'Rejected at delivery (open box)', returnedAt: now } : {}),
      ...(full && ORDER_REFUND_STATUS[overallRefundStatus(claimed)] ? { refundStatus: ORDER_REFUND_STATUS[overallRefundStatus(claimed)] } : {}),
      ...(collectCash || !isCod(order.paymentMethod) ? { paymentStatus: 'Paid' } : {}),
    };
    claimed.items.forEach((item) => {
      const index = order.items.findIndex((i) => String(i._id) === String(item.orderItemId));
      if (index >= 0) set[`items.${index}.openBoxReturnedQty`] = item.rejectedQty;
    });
    await Order.updateOne({ _id: order._id }, { $set: set }, { session });

    const notes = await SellerNotification.find({ order: order._id, status: { $nin: ['REJECTED', 'Rejected'] } }).session(session).lean();
    const returned = returnedPerSeller(notes, claimed.toObject().items);
    const held = claimed.missingClaim.status === 'PENDING' ? returnedPerSeller(notes, claimed.toObject().items, (i) => i.reason === 'MISSING') : notes.map(() => 0);
    for (const [i, note] of notes.entries()) {
      const gross = round2(note.totalAmount - returned[i]);
      const commission = round2((gross * Number(note.commissionRate || 0)) / 100);
      await SellerNotification.updateOne(
        { _id: note._id },
        {
          $set: {
            status: 'DELIVERED',
            paymentStatus: isCod(order.paymentMethod) && !collectCash ? 'Pending' : 'Paid',
            proofOfDeliveryUrl: proof,
            openBoxReturnedAmount: returned[i],
            openBoxHeldAmount: held[i],
            commissionAmount: commission,
            netSellerAmount: round2(gross - commission),
            ...(gross <= 0 && !held[i] ? { settlementStatus: 'REVERSED' } : {}),
          },
        },
        { session }
      );
    }

    if (collectCash) {
      await CodCashCollection.create(
        [{ collectionId: txnId('COD'), order: order._id, orderId: order.orderId, captainId, amount: claimed.payable, paymentMethod: 'COD', status: 'COLLECTED', notes: 'Open box delivery: accepted products only' }],
        { session }
      );
    }

    const earnings = Number(order.captainEarnings || 0);
    const captain = await Captain.findByIdAndUpdate(
      captainId,
      { $inc: { walletBalance: earnings, ...(collectCash ? { outstandingCash: claimed.payable, totalCodCollected: claimed.payable, cashCollected: claimed.payable } : {}) } },
      { ...AFTER, session }
    );
    if (!captain) throw httpError(404, 'Captain not found');
    if (earnings > 0) {
      const money = { amount: earnings, balanceBefore: round2(captain.walletBalance - earnings), balanceAfter: round2(captain.walletBalance) };
      await CaptainTransaction.create(
        [{ ...money, transactionId: txnId('CTX'), captainId, order: order._id, orderId: order.orderId, type: 'CREDIT', grossAmount: order.grandTotal, commissionRate: order.captainCommissionRate, commissionAmount: order.captainCommissionAmount, netAmount: earnings, description: `Delivery completed for Order #${order.orderId}`, status: 'COMPLETED' }],
        { session }
      );
      await PlatformLedger.create(
        [{ ...money, transactionId: txnId('TXN-LED-CAP'), category: 'CAPTAIN_EARNING', type: 'CREDIT', source: 'PLATFORM_TREASURY', destination: 'CAPTAIN', entityType: 'CAPTAIN', entityId: String(captainId), entityName: captain.name || 'Captain', referenceModel: 'Order', referenceId: order.orderId, referenceObjId: order._id, status: 'SUCCESS', description: `Delivery fee credited for Order #${order.orderId}` }],
        { session }
      );
      await CaptainNotification.create(
        [{ captainId, type: 'PAYMENT', title: 'Payment Credited!', message: `₹${earnings.toFixed(2)} credited to your wallet for Order #${order.orderId}`, orderId: order.orderId, order: order._id, amount: earnings, icon: 'account_balance_wallet' }],
        { session }
      );
    }
    await createReturnLegs(order, claimed, captainId, session);
    return claimed;
  });

  if (!doc) {
    // A duplicate request finished first
    const latest = await getInspection(order._id);
    if (latest.status === 'COMPLETED') return latest;
    throw httpError(409, 'The order status changed. Please refresh.');
  }
  await settleSellers(doc).catch((e) => console.error('[OpenBox] settlement:', e.message));
  if (!doc.isFullReturn) notifyUser(order, 'ORDER_DELIVERED', 'Order Delivered', `Your order #${order.orderId} has been delivered successfully.`);
  return doc;
};

// ── Exceptions ────────────────────────────────────────────────────────────────────
export const captainDispute = async (id, captainId, note) => {
  const order = await captainOrder(id, captainId);
  const text = String(note || '').trim().slice(0, 500);
  if (!text) throw httpError(400, 'Describe the problem');
  const doc = await OpenBoxInspection.findOneAndUpdate(
    { order: order._id, status: { $in: ['AWAITING_CUSTOMER', 'RETURN_REQUESTED'] } },
    { $set: { 'dispute.status': 'OPEN', 'dispute.raisedBy': 'Captain', 'dispute.note': text }, $push: { history: entry('DISPUTE_OPENED', 'Captain', captainId, text) } },
    AFTER
  );
  if (!doc) throw httpError(409, 'A dispute can only be raised before the products are collected');
  return doc;
};

/**
 * Decides a "product missing" claim exactly once. The only place that can release money for missing units,
 * so a future automatic rule only has to call this with its own actor name.
 */
export const decideMissingClaim = async (inspectionId, actor, actorId, approve, note) => {
  const result = await mongoose.connection.transaction(async (session) => {
    const before = await OpenBoxInspection.findOne({ _id: inspectionId }).session(session);
    if (before?.missingClaim.status !== 'PENDING') throw httpError(409, 'There is no missing product claim waiting for a decision');
    // Cash and seller amounts are final only after the delivery is completed
    if (before.status !== 'COMPLETED') throw httpError(409, 'The claim can be decided after the captain completes the delivery');
    const order = await Order.findById(before.order).session(session);
    const claim = before.missingClaim;
    const method = String(order.paymentMethod).toUpperCase();
    const reversedTotal = round2(before.reversedTotal + claim.amount);

    const $set = {
      'missingClaim.status': approve ? 'APPROVED' : 'REJECTED',
      'missingClaim.decidedBy': String(actorId),
      'missingClaim.decidedAt': new Date(),
      'missingClaim.decisionNote': note,
    };
    if (approve) {
      Object.assign($set, {
        reversedTotal,
        feesReversed: round2(before.feesReversed + claim.feesHeld),
        payable: round2(order.grandTotal - reversedTotal),
        'missingRefund.status': claim.amount > 0 ? 'PENDING' : 'NOT_REQUIRED',
        // Cash cannot be sent back, so COD claims are refunded to the customer's wallet
        'missingRefund.method': ['COD', 'WALLET'].includes(method) ? 'WALLET' : 'RAZORPAY',
        'missingRefund.amount': claim.amount,
        'missingRefund.gatewayPaymentId': ['COD', 'WALLET'].includes(method) ? '' : order.razorpay?.paymentId || '',
      });
    } else {
      $set.isFullReturn = false; // at least the claimed units count as delivered
    }
    const doc = await OpenBoxInspection.findOneAndUpdate(
      { _id: before._id, status: 'COMPLETED', 'missingClaim.status': 'PENDING' },
      { $set, $push: { history: entry(approve ? 'MISSING_APPROVED' : 'MISSING_REJECTED', actor, actorId, note) } },
      { ...AFTER, session }
    );
    if (!doc) throw httpError(409, 'This claim has already been decided');

    const notes = await SellerNotification.find({ order: order._id, openBoxHeldAmount: { $gt: 0 } }).session(session).lean();
    for (const n of notes) {
      const returnedAmount = approve ? n.openBoxReturnedAmount : round2(n.openBoxReturnedAmount - n.openBoxHeldAmount);
      const gross = round2(n.totalAmount - returnedAmount);
      const commission = round2((gross * Number(n.commissionRate || 0)) / 100);
      await SellerNotification.updateOne(
        { _id: n._id },
        { $set: { openBoxHeldAmount: 0, openBoxReturnedAmount: returnedAmount, commissionAmount: commission, netSellerAmount: round2(gross - commission), ...(gross <= 0 ? { settlementStatus: 'REVERSED' } : {}) } },
        { session }
      );
    }

    const orderSet = { 'openBox.payable': doc.payable };
    if (!approve) {
      for (const item of before.items.filter((i) => i.reason === 'MISSING')) {
        const index = order.items.findIndex((i) => String(i._id) === String(item.orderItemId));
        if (index >= 0) orderSet[`items.${index}.openBoxReturnedQty`] = 0;
      }
      if (before.isFullReturn) Object.assign(orderSet, { orderStatus: 'Delivered', returnStatus: null, refundStatus: null, returnReason: '' });
    }
    await Order.updateOne({ _id: order._id }, { $set: orderSet }, { session });
    await syncOrder(doc, session);
    return { doc, order };
  });

  const { doc, order } = result;
  await settleSellers(doc).catch((e) => console.error('[OpenBox] settlement:', e.message));
  notifyUser(
    order,
    approve ? 'ORDER_MISSING_APPROVED' : 'ORDER_MISSING_REJECTED',
    approve ? 'Missing product claim approved' : 'Missing product claim rejected',
    approve ? `₹${doc.missingClaim.amount.toFixed(2)} will be refunded for order #${order.orderId}.` : `Your missing product claim for order #${order.orderId} was not approved.`
  );
  // PENDING is already saved, so the sweep resumes this if the process stops here
  if (approve) setImmediate(() => processOpenBoxRefund(doc._id, { part: 'missingRefund' }).catch((e) => console.error('[OpenBox] refund:', e.message)));
  return doc;
};

export const adminAction = async (inspectionId, adminId, action, note) => {
  const text = String(note || '').trim().slice(0, 500);
  const doc = await OpenBoxInspection.findById(inspectionId);
  if (!doc) throw httpError(404, 'Open box record not found');
  if (action !== 'RETRY_REFUND' && !text) throw httpError(400, 'Add a note explaining this action');

  if (action === 'RETRY_REFUND') {
    const failed = REFUND_PARTS.filter((part) => doc[part].status === 'FAILED');
    if (!failed.length) throw httpError(409, 'Only a failed refund can be retried');
    await OpenBoxInspection.updateOne({ _id: doc._id }, { $push: { history: entry('REFUND_RETRY', 'Admin', adminId, text) } });
    for (const part of failed) await processOpenBoxRefund(doc._id, { part, retryFailed: true });
    return OpenBoxInspection.findById(doc._id);
  }
  if (action === 'APPROVE_MISSING' || action === 'REJECT_MISSING') {
    return decideMissingClaim(doc._id, 'Admin', adminId, action === 'APPROVE_MISSING', text);
  }
  if (action === 'ACCEPT_ON_BEHALF') {
    const order = await Order.findById(doc.order);
    return acceptInspection(order, 'Admin', adminId, text);
  }
  if (action === 'REOPEN') {
    // Only before collection: no goods or money have moved yet
    const order = await Order.findById(doc.order).select('grandTotal');
    const items = doc.items.map((i) => ({ ...i.toObject(), rejectedQty: 0, reason: '', note: '', images: [], refundAmount: 0 }));
    const saved = await OpenBoxInspection.findOneAndUpdate(
      { _id: doc._id, status: { $in: ['RETURN_REQUESTED', 'ACCEPTED'] } },
      {
        $set: { status: 'AWAITING_CUSTOMER', items, hasReturns: false, isFullReturn: false, rejectedItemsTotal: 0, feesReversed: 0, reversedTotal: 0, missingClaim: { status: 'NONE' }, payable: order.grandTotal, decidedAt: null, acceptedAt: null, ...(doc.dispute.status === 'OPEN' ? { 'dispute.status': 'RESOLVED', 'dispute.resolution': text } : {}) },
        $push: { history: entry('REOPENED', 'Admin', adminId, text) },
      },
      AFTER
    );
    if (!saved) throw httpError(409, 'This can only be reopened before the products are collected');
    await mirrorStatus(doc.order, 'AWAITING_CUSTOMER', { 'openBox.acceptedAt': null, 'openBox.payable': order.grandTotal });
    return saved;
  }
  if (action === 'OPEN_DISPUTE' || action === 'RESOLVE_DISPUTE') {
    const open = action === 'OPEN_DISPUTE';
    const saved = await OpenBoxInspection.findOneAndUpdate(
      { _id: doc._id, 'dispute.status': open ? { $ne: 'OPEN' } : 'OPEN' },
      {
        $set: open ? { 'dispute.status': 'OPEN', 'dispute.raisedBy': 'Admin', 'dispute.note': text } : { 'dispute.status': 'RESOLVED', 'dispute.resolution': text },
        $push: { history: entry(open ? 'DISPUTE_OPENED' : 'DISPUTE_RESOLVED', 'Admin', adminId, text) },
      },
      AFTER
    );
    if (!saved) throw httpError(409, open ? 'A dispute is already open' : 'There is no open dispute');
    return saved;
  }
  throw httpError(400, 'Unknown action');
};

/** Finishes seller settlements that were interrupted by a crash. */
export const sweepOpenBoxSettlements = async () => {
  const open = await OpenBoxInspection.find({ status: 'COMPLETED', sellersSettled: false, 'missingClaim.status': { $ne: 'PENDING' }, completedAt: { $lt: new Date(Date.now() - 60000) } }).limit(50);
  for (const doc of open) await settleSellers(doc).catch((e) => console.warn('[OpenBox] settlement sweep:', e.message));
};
