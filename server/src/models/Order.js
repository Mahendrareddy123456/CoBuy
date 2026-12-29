import mongoose from 'mongoose';
import { ORDER_STATUSES } from '@cobuy/shared';

const orderSchema = new mongoose.Schema(
  {
    orderNumber: { type: String, required: true, unique: true, trim: true, index: true },
    poolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Pool',
      required: true,
      unique: true,
      index: true,
    },
    retailer: { type: String, required: true, trim: true },
    externalRetailerOrderRef: { type: String, trim: true, default: '' },
    retailerConfirmedAt: { type: Date, default: null },
    status: {
      type: String,
      enum: Object.values(ORDER_STATUSES),
      default: ORDER_STATUSES.PENDING_ADMIN_FULFILLMENT,
      index: true,
    },
    totalOriginalPaise: { type: Number, required: true, min: 0 },
    totalDiscountPaise: { type: Number, required: true, min: 0 },
    totalTaxPaise: { type: Number, required: true, min: 0, default: 0 },
    totalShippingPaise: { type: Number, required: true, min: 0, default: 0 },
    totalPlatformFeePaise: { type: Number, required: true, min: 0, default: 0 },
    totalPayablePaise: { type: Number, required: true, min: 0 },
    managedByAdminId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    adapterType: { type: String, default: 'ADMIN_MANUAL' },
    notes: { type: String, default: '' },
  },
  { timestamps: true }
);

export const Order = mongoose.models.Order || mongoose.model('Order', orderSchema);
