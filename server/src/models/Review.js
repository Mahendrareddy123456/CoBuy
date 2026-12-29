import mongoose from 'mongoose';

const reviewSchema = new mongoose.Schema(
  {
    reviewerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    targetUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    poolId: { type: mongoose.Schema.Types.ObjectId, ref: 'Pool', required: true, index: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, trim: true, maxlength: 800, default: '' },
    isVerifiedTransaction: { type: Boolean, default: false },
  },
  { timestamps: true }
);

reviewSchema.index({ reviewerId: 1, poolId: 1, targetUserId: 1 }, { unique: true });

export const Review = mongoose.models.Review || mongoose.model('Review', reviewSchema);
