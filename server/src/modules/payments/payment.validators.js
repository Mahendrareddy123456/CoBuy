import { z } from 'zod';

const objectIdString = z.string().trim().regex(/^[a-f0-9]{24}$/i, 'Invalid ObjectId');

export const createPaymentOrderSchema = z.object({
  poolId: objectIdString,
});

export const verifyPaymentSchema = z.object({
  razorpayOrderId: z.string().trim().min(5),
  razorpayPaymentId: z.string().trim().min(5),
  razorpaySignature: z.string().trim().min(16),
});

export const requestRefundSchema = z.object({
  amountPaise: z.number().int('amountPaise must be an integer in paise').positive().optional(),
  reason: z.string().trim().min(3).max(400),
});

export const processRefundSchema = z.object({
  action: z.enum(['APPROVE_AND_REFUND', 'REJECT']),
  note: z.string().trim().max(400).optional().default(''),
});
