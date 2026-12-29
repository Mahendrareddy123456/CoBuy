import mongoose from 'mongoose';
import { COMPLAINT_STATUSES } from '@cobuy/shared';

const complaintSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    poolId: { type: mongoose.Schema.Types.ObjectId, ref: 'Pool', default: null, index: true },
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', default: null },
    category: {
      type: String,
      enum: ['PAYMENT', 'REFUND', 'FULFILLMENT', 'OFFER_DISPUTE', 'USER_CONDUCT', 'OTHER'],
      required: true,
    },
    subject: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, required: true, trim: true, maxlength: 2000 },
    status: {
      type: String,
      enum: Object.values(COMPLAINT_STATUSES),
      default: COMPLAINT_STATUSES.OPEN,
      index: true,
    },
    assignedAdminId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    resolutionNote: { type: String, default: '' },
    resolvedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export const Complaint = mongoose.models.Complaint || mongoose.model('Complaint', complaintSchema);
