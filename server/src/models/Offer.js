import mongoose from 'mongoose';
import { OFFER_TYPES, OFFER_VERIFICATION_STATUSES } from '@cobuy/shared';

const offerSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, trim: true, default: '' },
    offerType: { type: String, enum: Object.values(OFFER_TYPES), required: true, index: true },
    categorySlug: { type: String, required: true, lowercase: true, trim: true, index: true },
    retailer: { type: String, required: true, trim: true, index: true },
    brand: { type: String, trim: true, default: '' },
    mallOrVenue: { type: String, trim: true, default: '' },
    city: { type: String, trim: true, default: '', index: true },
    promoCode: { type: String, trim: true, default: '' },
    discountPercent: { type: Number, min: 0, max: 100, default: 0 },
    flatDiscountPaise: {
      type: Number,
      min: 0,
      default: 0,
      validate: {
        validator: Number.isSafeInteger,
        message: 'flatDiscountPaise must be an integer in paise',
      },
    },
    maxDiscountPaise: {
      type: Number,
      min: 0,
      default: null,
      validate: {
        validator: (v) => v === null || Number.isSafeInteger(v),
        message: 'maxDiscountPaise must be null or an integer in paise',
      },
    },
    minOrderValuePaise: { type: Number, min: 0, default: 0 },
    minParticipants: { type: Number, min: 2, default: 2 },
    maxParticipants: { type: Number, min: 2, default: 2 },
    terms: { type: [String], default: [] },
    validFrom: { type: Date, required: true },
    validUntil: { type: Date, required: true, index: true },
    verificationStatus: {
      type: String,
      enum: Object.values(OFFER_VERIFICATION_STATUSES),
      default: OFFER_VERIFICATION_STATUSES.PENDING_REVIEW,
      index: true,
    },
    verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    verifiedAt: { type: Date, default: null },
    isActive: { type: Boolean, default: true, index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

offerSchema.index({ categorySlug: 1, verificationStatus: 1, isActive: 1, validUntil: 1 });

export const Offer = mongoose.models.Offer || mongoose.model('Offer', offerSchema);
