import mongoose from 'mongoose';
import { REFUND_STATUSES } from '@cobuy/shared';

const refundSchema = new mongoose.Schema(
  {
    paymentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Payment', required: true, index: true },
    poolId: { type: mongoose.Schema.Types.ObjectId, ref: 'Pool', required: true, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    orderItemId: { type: mongoose.Schema.Types.ObjectId, ref: 'OrderItem', default: null },
    razorpayRefundId: { type: String, sparse: true, unique: true },
    amountPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isSafeInteger,
        message: 'amountPaise must be an integer in paise',
      },
    },
    reason: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: Object.values(REFUND_STATUSES),
      default: REFUND_STATUSES.REQUESTED,
      index: true,
    },
    processedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    processedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export const Refund = mongoose.models.Refund || mongoose.model('Refund', refundSchema);
