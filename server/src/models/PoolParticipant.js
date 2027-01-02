import mongoose from 'mongoose';
import { PARTICIPANT_STATUSES } from '@cobuy/shared';

const participantPricingSnapshotSchema = new mongoose.Schema(
  {
    originalValuePaise: { type: Number, required: true, min: 0 },
    shareRatio: { type: Number, required: true, min: 0, max: 1 },
    discountPaise: { type: Number, required: true, min: 0 },
    taxPaise: { type: Number, required: true, min: 0, default: 0 },
    shippingPaise: { type: Number, required: true, min: 0, default: 0 },
    platformFeePaise: { type: Number, required: true, min: 0, default: 0 },
    payablePaise: { type: Number, required: true, min: 0 },
    savingsPaise: { type: Number, required: true, min: 0 },
    capturedAt: { type: Date, required: true },
  },
  { _id: false }
);

const poolParticipantSchema = new mongoose.Schema(
  {
    poolId: { type: mongoose.Schema.Types.ObjectId, ref: 'Pool', required: true, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    quantity: { type: Number, required: true, min: 1, default: 1 },
    selectedVariant: { type: mongoose.Schema.Types.Mixed, default: {} },
    originalValuePaise: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: Object.values(PARTICIPANT_STATUSES),
      default: PARTICIPANT_STATUSES.JOINED,
      index: true,
    },
    isCreator: { type: Boolean, default: false },
    excludedUserIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
      default: [],
    },
    pricingSnapshot: { type: participantPricingSnapshotSchema, default: null },
    paymentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Payment', default: null },
    joinedAt: { type: Date, default: Date.now },
    cancelledAt: { type: Date, default: null },
  },
  { timestamps: true }
);

// Prevent duplicate participation in the same pool
poolParticipantSchema.index({ poolId: 1, userId: 1 }, { unique: true });

export const PoolParticipant =
  mongoose.models.PoolParticipant || mongoose.model('PoolParticipant', poolParticipantSchema);
