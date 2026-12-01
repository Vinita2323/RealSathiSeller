import mongoose from 'mongoose';
import OpenBoxInspection from '../models/OpenBoxInspection.model.js';
import OpenBoxSetting, { MISSING_CLAIM_MODES } from '../models/OpenBoxSetting.model.js';
import ReturnRequest from '../models/ReturnRequest.model.js';
import * as service from '../services/openBoxService.js';
import { invalidateCaptainDashboardCache } from './captainController.js';
import { invalidateUserOrdersCache, invalidateSellerNotifCache } from './orderController.js';

const handle = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (err) {
    // Expected business errors keep their own status; everything else goes to the global handler
    if (err.statusCode) return res.status(err.statusCode).json({ success: false, message: err.message });
    next(err);
  }
};

const refreshCaches = (doc) => {
  invalidateCaptainDashboardCache(String(doc.captain));
  invalidateUserOrdersCache(String(doc.user));
  invalidateSellerNotifCache();
};

const send = (res, doc, message) => {
  refreshCaches(doc);
  res.status(200).json({ success: true, message, inspection: doc });
};

// Read view shared by customer and captain. "inspection" is null until the captain has arrived.
const view = async (res, order) => {
  if (!order) throw service.httpError(404, 'Order not found');
  const inspection = order.openBox?.enabled ? await OpenBoxInspection.findOne({ order: order._id }).lean() : null;
  res.status(200).json({
    success: true,
    enabled: Boolean(order.openBox?.enabled),
    inspection,
    order: {
      orderId: order.orderId,
      grandTotal: order.grandTotal,
      paymentMethod: order.paymentMethod,
      deliveryOtpVerified: order.deliveryOtpVerified,
      items: order.items.map((i) => ({ orderItemId: i._id, name: i.name, image: i.image, quantity: i.quantity, price: i.price, variantTitle: i.variantTitle, eligible: i.openBoxEligible })),
    },
  });
};

// Customer
export const getForCustomer = handle(async (req, res) => view(res, await service.findOrder(req.params.orderId, { user: req.user.id })));
export const accept = handle(async (req, res) => send(res, await service.customerAccept(req.params.orderId, req.user.id), 'Thank you. The captain will now complete the delivery.'));
export const requestReturn = handle(async (req, res) => send(res, await service.customerReturn(req.params.orderId, req.user.id, req.body?.items), 'Return request sent to the captain.'));

// Captain
export const getForCaptain = handle(async (req, res) => view(res, await service.findOrder(req.params.orderId, { captainId: req.user.id })));
export const reached = handle(async (req, res) => send(res, await service.markReached(req.params.orderId, req.user.id), 'Customer notified to check the products.'));
export const collect = handle(async (req, res) => send(res, await service.captainCollect(req.params.orderId, req.user.id, req.body || {}), 'Returned products collected.'));
export const complete = handle(async (req, res) => send(res, await service.captainComplete(req.params.orderId, req.user.id, req.body?.proofUrl), 'Order completed.'));
export const dispute = handle(async (req, res) => send(res, await service.captainDispute(req.params.orderId, req.user.id, req.body?.note), 'Dispute sent to admin.'));

// Admin
const escapeRegex = (s) => String(s).slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const adminList = handle(async (req, res) => {
  const { order, customer, seller, captain, from, to, status, refundStatus, dispute: disputeStatus, missing, all } = req.query;
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
  const like = (v) => ({ $regex: escapeRegex(v), $options: 'i' });

  const match = {};
  // Disputes raised before the customer decided are shown too, even though nothing is returned yet
  if (all !== 'true') match.$or = [{ hasReturns: true }, { 'dispute.status': { $ne: 'NONE' } }];
  if (order) match.orderId = like(order);
  if (status) match.status = String(status);
  if (missing) match['missingClaim.status'] = String(missing);
  if (refundStatus) match.$and = [{ $or: [{ 'refund.status': String(refundStatus) }, { 'missingRefund.status': String(refundStatus) }] }];
  if (disputeStatus) match['dispute.status'] = String(disputeStatus);
  if (seller) match['items.seller'] = like(seller);
  const start = from ? new Date(from) : null;
  const end = to ? new Date(`${String(to).slice(0, 10)}T23:59:59.999`) : null;
  if ((start && isNaN(start)) || (end && isNaN(end))) throw service.httpError(400, 'Invalid date');
  if (start || end) match.createdAt = { ...(start ? { $gte: start } : {}), ...(end ? { $lte: end } : {}) };

  const people = (model, value) => mongoose.model(model).distinct('_id', { $or: [{ name: like(value) }, { phone: like(value) }] });
  if (customer) match.user = { $in: await people('User', customer) };
  if (captain) match.captain = { $in: await people('Captain', captain) };

  const [records, total, refundA, refundB, pendingClaims] = await Promise.all([
    OpenBoxInspection.find(match).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).populate('user', 'name phone').populate('captain', 'name phone').lean(),
    OpenBoxInspection.countDocuments(match),
    ...['refund', 'missingRefund'].map((part) =>
      OpenBoxInspection.aggregate([{ $match: { hasReturns: true } }, { $group: { _id: `$${part}.status`, count: { $sum: 1 }, amount: { $sum: `$${part}.amount` } } }])),
    OpenBoxInspection.countDocuments({ 'missingClaim.status': 'PENDING' }),
  ]);
  const summary = ['PENDING', 'PROCESSING', 'COMPLETED', 'FAILED'].map((_id) => {
    const rows = [...refundA, ...refundB].filter((x) => x._id === _id);
    return { _id, count: rows.reduce((n, x) => n + x.count, 0), amount: rows.reduce((n, x) => n + x.amount, 0) };
  });
  const legs = await ReturnRequest.find({ source: 'OPEN_BOX', order: { $in: records.map((r) => r.order) } }).select('order returnId productName quantity status').lean();
  for (const r of records) r.returnLegs = legs.filter((l) => String(l.order) === String(r.order));
  res.status(200).json({ success: true, records, total, page, pages: Math.max(1, Math.ceil(total / limit)), summary, pendingClaims });
});

export const adminAct = handle(async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) throw service.httpError(404, 'Open box record not found');
  send(res, await service.adminAction(req.params.id, req.user.id, req.body?.action, req.body?.note), 'Updated');
});

export const getSettings = handle(async (req, res) => {
  res.status(200).json({ success: true, settings: await OpenBoxSetting.getSettings() });
});

export const updateSettings = handle(async (req, res) => {
  const { enabled, excludedCategories, refundFeesOnFullReturn, missingClaimMode } = req.body || {};
  const $set = { updatedBy: String(req.user.id) };
  if (typeof enabled === 'boolean') $set.enabled = enabled;
  if (typeof refundFeesOnFullReturn === 'boolean') $set.refundFeesOnFullReturn = refundFeesOnFullReturn;
  if (missingClaimMode !== undefined) {
    if (!MISSING_CLAIM_MODES.includes(missingClaimMode)) throw service.httpError(400, 'Unknown missing claim mode');
    $set.missingClaimMode = missingClaimMode;
  }
  if (Array.isArray(excludedCategories)) $set.excludedCategories = [...new Set(excludedCategories.map((c) => String(c).trim()).filter(Boolean))].slice(0, 200);
  const settings = await OpenBoxSetting.findOneAndUpdate({ key: 'default' }, { $set }, { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }).lean();
  res.status(200).json({ success: true, message: 'Open box settings saved', settings });
});
