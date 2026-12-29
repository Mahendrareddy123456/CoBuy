import mongoose from 'mongoose';

const poolEventSchema = new mongoose.Schema(
  {
    poolId: { type: mongoose.Schema.Types.ObjectId, ref: 'Pool', required: true, index: true },
    eventType: { type: String, required: true, index: true },
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    fromStatus: { type: String, default: null },
    toStatus: { type: String, default: null },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

poolEventSchema.index({ poolId: 1, createdAt: -1 });

export const PoolEvent = mongoose.models.PoolEvent || mongoose.model('PoolEvent', poolEventSchema);
