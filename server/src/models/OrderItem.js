import mongoose from 'mongoose';
import { FULFILLMENT_MODES, FULFILLMENT_STATUSES } from '@cobuy/shared';

const orderItemSchema = new mongoose.Schema(
  {
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    poolId: { type: mongoose.Schema.Types.ObjectId, ref: 'Pool', required: true, index: true },
    participantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PoolParticipant',
      required: true,
      index: true,
    },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    categorySlug: { type: String, required: true, lowercase: true, trim: true },
    titleSnapshot: { type: String, required: true },
    variantSnapshot: { type: mongoose.Schema.Types.Mixed, default: {} },
    quantity: { type: Number, required: true, min: 1 },
    fulfillmentMode: {
      type: String,
      enum: Object.values(FULFILLMENT_MODES),
      required: true,
    },
    fulfillmentStatus: {
      type: String,
      enum: Object.values(FULFILLMENT_STATUSES),
      default: FULFILLMENT_STATUSES.PENDING,
      index: true,
    },
    originalValuePaise: { type: Number, required: true, min: 0 },
    discountPaise: { type: Number, required: true, min: 0 },
    payablePaise: { type: Number, required: true, min: 0 },
    shippingAddressSnapshot: { type: mongoose.Schema.Types.Mixed, default: null },
    cancelledAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export const OrderItem = mongoose.models.OrderItem || mongoose.model('OrderItem', orderItemSchema);
