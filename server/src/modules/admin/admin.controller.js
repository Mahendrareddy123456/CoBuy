import mongoose from 'mongoose';
import { z } from 'zod';
import {
  COMPLAINT_STATUSES,
  PAYMENT_STATUSES,
  POOL_STATUSES,
  REFUND_STATUSES,
  USER_ROLES,
} from '@cobuy/shared';
import { Complaint, Payment, Pool, Refund, User } from '../../models/index.js';
import { ApiError } from '../../utils/ApiError.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { recordAuditLog } from '../../services/audit.service.js';

const updateRoleSchema = z.object({
  role: z.enum(Object.values(USER_ROLES)),
  permissions: z.array(z.string().trim().min(1).max(60)).max(40).optional(),
});

const verifyHolderSchema = z.object({
  isOfferHolderVerified: z.boolean(),
  notes: z.string().trim().max(400).optional().default(''),
});

const createComplaintSchema = z.object({
  poolId: z.string().regex(/^[a-f0-9]{24}$/i).optional(),
  orderId: z.string().regex(/^[a-f0-9]{24}$/i).optional(),
  category: z.enum(['PAYMENT', 'REFUND', 'FULFILLMENT', 'OFFER_DISPUTE', 'USER_CONDUCT', 'OTHER']),
  subject: z.string().trim().min(3).max(160),
  description: z.string().trim().min(5).max(2000),
});

const resolveComplaintSchema = z.object({
  status: z.enum(Object.values(COMPLAINT_STATUSES)),
  resolutionNote: z.string().trim().max(1000).optional().default(''),
});

function parseOrThrow(schema, payload) {
  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    throw ApiError.badRequest(
      'Validation failed',
      parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      'VALIDATION_ERROR'
    );
  }
  return parsed.data;
}

export const getAdminOverview = asyncHandler(async (_req, res) => {
  const [
    totalCustomers,
    activeSplits,
    completedSplits,
    totalTransactions,
    pendingPayments,
    totalRefunds,
    revenueAgg,
    categoryStats,
  ] = await Promise.all([
    User.countDocuments({ role: USER_ROLES.CUSTOMER }),
    Pool.countDocuments({
      status: { $in: [POOL_STATUSES.OPEN, POOL_STATUSES.FULL, POOL_STATUSES.AWAITING_PAYMENT] },
    }),
    Pool.countDocuments({ status: POOL_STATUSES.COMPLETED }),
    Payment.countDocuments({ status: PAYMENT_STATUSES.CAPTURED }),
    Payment.countDocuments({ status: PAYMENT_STATUSES.CREATED }),
    Refund.countDocuments({}),
    Payment.aggregate([
      { $match: { status: PAYMENT_STATUSES.CAPTURED } },
      { $group: { _id: null, totalPaise: { $sum: '$amountPaise' } } },
    ]),
    Pool.aggregate([{ $group: { _id: '$categorySlug', count: { $sum: 1 } } }]),
  ]);

  const grossCapturedPaise = revenueAgg[0]?.totalPaise ?? 0;

  res.status(200).json({
    success: true,
    data: {
      metrics: {
        totalCustomers,
        activeSplits,
        completedSplits,
        totalTransactions,
        pendingPayments,
        totalRefunds,
        grossCapturedPaise,
      },
      categoryBreakdown: Object.fromEntries(categoryStats.map((c) => [c._id, c.count])),
    },
  });
});

export const listUsers = asyncHandler(async (_req, res) => {
  const users = await User.find({}).select('-passwordHash').sort({ createdAt: -1 }).limit(100).lean();
  res.status(200).json({ success: true, data: { users } });
});

export const setOfferHolderVerification = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) throw ApiError.badRequest('Invalid user id');
  const data = parseOrThrow(verifyHolderSchema, req.body);

  const user = await User.findById(id);
  if (!user) throw ApiError.notFound('User not found');

  user.isOfferHolderVerified = data.isOfferHolderVerified;
  user.offerVerificationMeta = {
    verifiedBy: req.user._id,
    verifiedAt: new Date(),
    notes: data.notes,
  };
  await user.save();

  await recordAuditLog({
    req,
    actorId: req.user._id,
    actorRole: req.user.role,
    action: 'USER_OFFER_HOLDER_VERIFIED',
    entityType: 'User',
    entityId: user._id,
    afterState: { isOfferHolderVerified: user.isOfferHolderVerified },
  });

  res.status(200).json({
    success: true,
    data: {
      user: {
        id: String(user._id),
        name: user.name,
        isOfferHolderVerified: user.isOfferHolderVerified,
      },
    },
  });
});

export const updateUserRole = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) throw ApiError.badRequest('Invalid user id');
  const data = parseOrThrow(updateRoleSchema, req.body);

  const user = await User.findById(id);
  if (!user) throw ApiError.notFound('User not found');

  const before = { role: user.role, permissions: user.permissions };
  user.role = data.role;
  if (data.permissions) user.permissions = data.permissions;
  await user.save();

  await recordAuditLog({
    req,
    actorId: req.user._id,
    actorRole: req.user.role,
    action: 'USER_ROLE_UPDATED',
    entityType: 'User',
    entityId: user._id,
    beforeState: before,
    afterState: { role: user.role, permissions: user.permissions },
  });

  res.status(200).json({
    success: true,
    data: { user: { id: String(user._id), role: user.role, permissions: user.permissions } },
  });
});

export const createComplaint = asyncHandler(async (req, res) => {
  const data = parseOrThrow(createComplaintSchema, req.body);
  const complaint = await Complaint.create({
    ...data,
    userId: req.user._id,
    status: COMPLAINT_STATUSES.OPEN,
  });

  await recordAuditLog({
    req,
    actorId: req.user._id,
    actorRole: req.user.role,
    action: 'COMPLAINT_CREATED',
    entityType: 'Complaint',
    entityId: complaint._id,
  });

  res.status(201).json({ success: true, data: { complaint } });
});

export const listComplaints = asyncHandler(async (_req, res) => {
  const complaints = await Complaint.find({}).sort({ createdAt: -1 }).limit(100).lean();
  res.status(200).json({ success: true, data: { complaints } });
});

export const resolveComplaint = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) throw ApiError.badRequest('Invalid complaint id');
  const data = parseOrThrow(resolveComplaintSchema, req.body);

  const complaint = await Complaint.findById(id);
  if (!complaint) throw ApiError.notFound('Complaint not found');

  complaint.status = data.status;
  complaint.resolutionNote = data.resolutionNote;
  complaint.assignedAdminId = req.user._id;
  if ([COMPLAINT_STATUSES.RESOLVED, COMPLAINT_STATUSES.CLOSED].includes(data.status)) {
    complaint.resolvedAt = new Date();
  }
  await complaint.save();

  await recordAuditLog({
    req,
    actorId: req.user._id,
    actorRole: req.user.role,
    action: 'COMPLAINT_UPDATED',
    entityType: 'Complaint',
    entityId: complaint._id,
    afterState: { status: complaint.status },
  });

  res.status(200).json({ success: true, data: { complaint } });
});

export const listAdminRefunds = asyncHandler(async (_req, res) => {
  const refunds = await Refund.find({})
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();
  const pendingCount = refunds.filter((r) => r.status === REFUND_STATUSES.REQUESTED).length;
  res.status(200).json({ success: true, data: { refunds, pendingCount } });
});
