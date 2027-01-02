import mongoose from 'mongoose';
import {
  CANCELLATION_REASONS,
  CANCELLATION_STATUSES,
  CANCELLATION_TARGET_TYPES,
} from '@cobuy/shared';

const cancellationSnapshotSchema = new mongoose.Schema(
  {
    paidPaise: { type: Number, default: 0, min: 0 },
    discountPaise: { type: Number, default: 0, min: 0 },
    taxPaise: { type: Number, default: 0, min: 0 },
    shippingPaise: { type: Number, default: 0, min: 0 },
    platformFeePaise: { type: Number, default: 0, min: 0 },
    nonRefundableFeePaise: { type: Number, default: 0, min: 0 },
    refundablePaise: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const cancellationRequestSchema = new mongoose.Schema(
  {
    targetType: {
      type: String,
      enum: Object.values(CANCELLATION_TARGET_TYPES),
      required: true,
      index: true,
    },
    targetId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      index: true,
    },
    poolId: { type: mongoose.Schema.Types.ObjectId, ref: 'Pool', default: null, index: true },
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', default: null, index: true },
    orderItemId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'OrderItem',
      default: null,
      index: true,
    },
    participantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PoolParticipant',
      default: null,
    },
    paymentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Payment', default: null },
    refundId: { type: mongoose.Schema.Types.ObjectId, ref: 'Refund', default: null },
    requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    requestedByRole: {
      type: String,
      enum: ['CUSTOMER', 'ADMIN', 'SUPER_ADMIN'],
      default: 'CUSTOMER',
    },
    reasonCode: {
      type: String,
      enum: Object.values(CANCELLATION_REASONS),
      default: CANCELLATION_REASONS.OTHER,
    },
    reason: { type: String, required: true, trim: true, maxlength: 500 },
    status: {
      type: String,
      enum: Object.values(CANCELLATION_STATUSES),
      default: CANCELLATION_STATUSES.PENDING_REVIEW,
      index: true,
    },
    requiresManualReview: { type: Boolean, default: false },
    retailerCancellationRequired: { type: Boolean, default: false },
    retailerCancellationVerified: { type: Boolean, default: false },
    retailerCancellationRef: { type: String, trim: true, default: '', maxlength: 120 },
    pricingSnapshot: { type: cancellationSnapshotSchema, default: () => ({}) },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
    reviewNote: { type: String, trim: true, default: '', maxlength: 500 },
    idempotencyKey: { type: String, sparse: true, unique: true },
  },
  { timestamps: true }
);

cancellationRequestSchema.index({ targetType: 1, targetId: 1, status: 1 });
cancellationRequestSchema.index({ requestedBy: 1, createdAt: -1 });

export const CancellationRequest =
  mongoose.models.CancellationRequest ||
  mongoose.model('CancellationRequest', cancellationRequestSchema);
