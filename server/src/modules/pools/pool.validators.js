import { z } from 'zod';

const objectIdString = z.string().trim().regex(/^[a-f0-9]{24}$/i, 'Invalid ObjectId');

export const createPoolSchema = z
  .object({
    title: z.string().trim().min(3).max(180),
    description: z.string().trim().max(1000).optional().default(''),
    offerId: objectIdString,
    productId: objectIdString,
    quantity: z.number().int().min(1).max(20).optional().default(1),
    selectedVariant: z.record(z.unknown()).optional().default({}),
    minParticipants: z.number().int().min(2).max(50).optional().default(2),
    maxParticipants: z.number().int().min(2).max(50).optional().default(2),
    expiresAt: z.coerce.date(),
    mallOrVenue: z.string().trim().max(120).optional().default(''),
    city: z.string().trim().min(2).max(80).optional(),
  })
  .refine((data) => data.maxParticipants >= data.minParticipants, {
    message: 'maxParticipants cannot be less than minParticipants',
    path: ['maxParticipants'],
  })
  .refine((data) => data.expiresAt.getTime() > Date.now(), {
    message: 'expiresAt must be in the future',
    path: ['expiresAt'],
  });

export const joinPoolSchema = z.object({
  productId: objectIdString,
  quantity: z.number().int().min(1).max(20).optional().default(1),
  selectedVariant: z.record(z.unknown()).optional().default({}),
});

export const lockPoolSchema = z.object({
  paymentDeadlineMinutes: z.number().int().min(5).max(1440).optional().default(30),
  taxPaise: z.number().int().min(0).optional().default(0),
  shippingPaise: z.number().int().min(0).optional().default(0),
  platformFeePaise: z.number().int().min(0).optional().default(0),
});
