import mongoose from 'mongoose';

const poolMessageSchema = new mongoose.Schema(
  {
    poolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Pool',
      required: true,
      index: true,
    },
    senderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    senderName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    text: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 1000,
    },
  },
  { timestamps: true }
);

poolMessageSchema.index({ poolId: 1, createdAt: 1 });

export const PoolMessage =
  mongoose.models.PoolMessage || mongoose.model('PoolMessage', poolMessageSchema);
