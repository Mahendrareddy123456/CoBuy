import mongoose from 'mongoose';

const inventoryReservationSchema = new mongoose.Schema(
  {
    poolId: { type: mongoose.Schema.Types.ObjectId, ref: 'Pool', required: true, index: true },
    participantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PoolParticipant',
      required: true,
    },
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    quantity: { type: Number, required: true, min: 1 },
    status: {
      type: String,
      enum: ['RESERVED', 'CONFIRMED', 'RELEASED', 'EXPIRED'],
      default: 'RESERVED',
      index: true,
    },
    expiresAt: { type: Date, required: true, index: true },
  },
  { timestamps: true }
);

inventoryReservationSchema.index({ productId: 1, status: 1, expiresAt: 1 });

export const InventoryReservation =
  mongoose.models.InventoryReservation ||
  mongoose.model('InventoryReservation', inventoryReservationSchema);
