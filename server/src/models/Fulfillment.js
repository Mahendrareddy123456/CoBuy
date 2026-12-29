import mongoose from 'mongoose';
import { FULFILLMENT_MODES, FULFILLMENT_STATUSES } from '@cobuy/shared';

const fulfillmentSchema = new mongoose.Schema(
  {
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    orderItemId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'OrderItem',
      required: true,
      unique: true,
    },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    mode: { type: String, enum: Object.values(FULFILLMENT_MODES), required: true },
    status: {
      type: String,
      enum: Object.values(FULFILLMENT_STATUSES),
      default: FULFILLMENT_STATUSES.PENDING,
      index: true,
    },
    // Physical product shipping fields
    shipping: {
      carrier: { type: String, default: '' },
      trackingNumber: { type: String, default: '' },
      trackingUrl: { type: String, default: '' },
      shippedAt: { type: Date, default: null },
      deliveredAt: { type: Date, default: null },
    },
    // Movie / digital ticket issuance fields (kept strictly separate from physical shipping)
    ticket: {
      bookingReference: { type: String, default: '' },
      cinemaName: { type: String, default: '' },
      theaterName: { type: String, default: '' },
      showDate: { type: Date, default: null },
      showTime: { type: String, default: '' },
      seatNumbers: { type: [String], default: [] },
      issuedAt: { type: Date, default: null },
      verifiedWithRetailer: { type: Boolean, default: false },
    },
    history: {
      type: [
        {
          status: { type: String, required: true },
          note: { type: String, default: '' },
          updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
          at: { type: Date, default: Date.now },
        },
      ],
      default: [],
    },
  },
  { timestamps: true }
);

export const Fulfillment =
  mongoose.models.Fulfillment || mongoose.model('Fulfillment', fulfillmentSchema);
