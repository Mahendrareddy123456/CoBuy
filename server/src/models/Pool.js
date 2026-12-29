import mongoose from 'mongoose';
import { POOL_STATUSES } from '@cobuy/shared';

const pricingSnapshotSchema = new mongoose.Schema(
  {
    totalOriginalPaise: { type: Number, required: true, min: 0 },
    totalDiscountPaise: { type: Number, required: true, min: 0 },
    taxPaise: { type: Number, required: true, min: 0, default: 0 },
    shippingPaise: { type: Number, required: true, min: 0, default: 0 },
    platformFeePaise: { type: Number, required: true, min: 0, default: 0 },
    poolPayablePaise: { type: Number, required: true, min: 0 },
    confirmedAt: { type: Date, required: true },
  },
  { _id: false }
);

const poolSchema = new mongoose.Schema(
  {
    shareCode: { type: String, required: true, unique: true, trim: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 180 },
    description: { type: String, trim: true, default: '' },
    creatorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    categoryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Category',
      required: true,
      index: true,
    },
    categorySlug: { type: String, required: true, lowercase: true, trim: true, index: true },
    offerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Offer', required: true, index: true },
    retailer: { type: String, required: true, trim: true, index: true },
    brand: { type: String, trim: true, default: '' },
    mallOrVenue: { type: String, trim: true, default: '' },
    city: { type: String, required: true, trim: true, index: true },
    status: {
      type: String,
      enum: Object.values(POOL_STATUSES),
      default: POOL_STATUSES.OPEN,
      index: true,
    },
    minParticipants: { type: Number, required: true, min: 2, default: 2 },
    maxParticipants: { type: Number, required: true, min: 2, default: 2 },
    currentParticipants: { type: Number, required: true, min: 0, default: 0 },
    expiresAt: { type: Date, required: true, index: true },
    paymentDeadlineAt: { type: Date, default: null },
    lockedAt: { type: Date, default: null },
    confirmedAt: { type: Date, default: null },
    estimatedOriginalTotalPaise: { type: Number, default: 0, min: 0 },
    estimatedSavingsPaise: { type: Number, default: 0, min: 0 },
    verifiedOfferHolder: { type: Boolean, default: false, index: true },
    // Immutable snapshot recorded once pool is confirmed
    pricingSnapshot: { type: pricingSnapshotSchema, default: null },
    version: { type: Number, default: 0 },
  },
  { timestamps: true }
);

poolSchema.pre('validate', function validateCapacity(next) {
  if (this.maxParticipants < this.minParticipants) {
    return next(new Error('maxParticipants cannot be less than minParticipants'));
  }
  return next();
});

poolSchema.index({ status: 1, categorySlug: 1, city: 1, expiresAt: 1 });
poolSchema.index({ title: 'text', retailer: 'text', brand: 'text', mallOrVenue: 'text' });

export const Pool = mongoose.models.Pool || mongoose.model('Pool', poolSchema);
