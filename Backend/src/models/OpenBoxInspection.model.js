import mongoose from 'mongoose';

export const OPEN_BOX_STATUSES = ['AWAITING_CUSTOMER', 'ACCEPTED', 'RETURN_REQUESTED', 'COLLECTED', 'COMPLETED'];
export const OPEN_BOX_REASONS = ['WRONG_PRODUCT', 'DAMAGED', 'EXPIRED', 'MISSING', 'QUALITY_ISSUE', 'OTHER'];
export const REFUND_STATUSES = ['NOT_REQUIRED', 'PENDING', 'PROCESSING', 'COMPLETED', 'FAILED'];

const itemSchema = new mongoose.Schema(
  {
    orderItemId: { type: mongoose.Schema.Types.ObjectId, required: true },
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' },
    name: String,
    image: String,
    seller: String,
    variantSku: { type: String, default: '' },
    variantTitle: { type: String, default: '' },
    price: { type: Number, required: true },
    quantity: { type: Number, required: true },
    eligible: { type: Boolean, default: true },
    rejectedQty: { type: Number, default: 0, min: 0 },
    reason: { type: String, enum: ['', ...OPEN_BOX_REASONS], default: '' },
    note: { type: String, default: '' },
    images: { type: [String], default: [] },
    refundAmount: { type: Number, default: 0 },
  },
  { _id: false }
);

const refundFields = () => ({
  status: { type: String, enum: REFUND_STATUSES, default: 'NOT_REQUIRED', index: true },
  method: { type: String, enum: ['NONE', 'RAZORPAY', 'WALLET'], default: 'NONE' },
  amount: { type: Number, default: 0 },
  gatewayPaymentId: { type: String, default: '' },
  gatewayRefundId: { type: String, default: '', index: true },
  attempts: { type: Number, default: 0 },
  lastError: { type: String, default: '' },
  startedAt: Date,
  completedAt: Date,
});

// One inspection per order. The unique index is what makes "reached customer" safe to repeat.
const openBoxInspectionSchema = new mongoose.Schema(
  {
    order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true, unique: true },
    orderId: { type: String, required: true, index: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    captain: { type: mongoose.Schema.Types.ObjectId, ref: 'Captain', required: true, index: true },
    status: { type: String, enum: OPEN_BOX_STATUSES, default: 'AWAITING_CUSTOMER', index: true },
    items: [itemSchema],
    paymentMethod: String,
    hasReturns: { type: Boolean, default: false, index: true },
    isFullReturn: { type: Boolean, default: false },
    refundFeesOnFullReturn: { type: Boolean, default: true },
    rejectedItemsTotal: { type: Number, default: 0 },
    feesReversed: { type: Number, default: 0 },
    reversedTotal: { type: Number, default: 0 }, // items + fees the customer does not pay for
    payable: { type: Number, default: 0 }, // what the customer pays in the end
    reachedAt: Date,
    decidedAt: Date,
    acceptedAt: Date,
    collectedAt: Date,
    collectionProofUrl: { type: String, default: '' },
    completedAt: Date,
    sellersSettled: { type: Boolean, default: false },
    refund: refundFields(),
    // "Product missing" units. The refund below is created only after the claim is approved.
    missingClaimMode: { type: String, default: 'ADMIN_APPROVAL' },
    missingClaim: {
      status: { type: String, enum: ['NONE', 'PENDING', 'APPROVED', 'REJECTED'], default: 'NONE', index: true },
      amount: { type: Number, default: 0 }, // what an approval refunds
      feesHeld: { type: Number, default: 0 }, // part of the amount above that is delivery / COD fees
      // Captain's evidence. Recorded only; it never moves money.
      captainConfirmed: { type: Boolean, default: null },
      captainNote: { type: String, default: '' },
      proofUrl: { type: String, default: '' },
      decidedBy: { type: String, default: '' },
      decidedAt: Date,
      decisionNote: { type: String, default: '' },
    },
    missingRefund: refundFields(),
    dispute: {
      status: { type: String, enum: ['NONE', 'OPEN', 'RESOLVED'], default: 'NONE', index: true },
      raisedBy: { type: String, default: '' },
      note: { type: String, default: '' },
      resolution: { type: String, default: '' },
    },
    history: [
      {
        _id: false,
        event: { type: String, required: true },
        actor: { type: String, required: true },
        actorId: { type: String, default: '' },
        note: { type: String, default: '' },
        at: { type: Date, default: Date.now },
      },
    ],
  },
  { timestamps: true }
);

openBoxInspectionSchema.index({ hasReturns: 1, createdAt: -1 });

export default mongoose.model('OpenBoxInspection', openBoxInspectionSchema);
