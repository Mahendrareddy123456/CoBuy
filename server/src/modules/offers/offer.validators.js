import { z } from 'zod';
import { OFFER_TYPES, OFFER_VERIFICATION_STATUSES } from '@cobuy/shared';

const baseOfferFields = {
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().max(1000).optional().default(''),
  offerType: z.enum(Object.values(OFFER_TYPES)),
  categorySlug: z.string().trim().toLowerCase().min(2).max(40),
  retailer: z.string().trim().min(1).max(100),
  brand: z.string().trim().max(80).optional().default(''),
  mallOrVenue: z.string().trim().max(120).optional().default(''),
  city: z.string().trim().max(80).optional().default(''),
  promoCode: z.string().trim().max(60).optional().default(''),
  discountPercent: z.number().min(0).max(100).optional().default(0),
  flatDiscountPaise: z.number().int('flatDiscountPaise must be an integer in paise').min(0).optional().default(0),
  maxDiscountPaise: z.number().int('maxDiscountPaise must be an integer in paise').min(0).nullable().optional().default(null),
  minOrderValuePaise: z.number().int().min(0).optional().default(0),
  minParticipants: z.number().int().min(2).max(100).optional().default(2),
  maxParticipants: z.number().int().min(2).max(100).optional().default(2),
  terms: z.array(z.string().trim().min(1).max(300)).max(20).optional().default([]),
  validFrom: z.coerce.date(),
  validUntil: z.coerce.date(),
  isActive: z.boolean().optional().default(true),
};

export const createOfferSchema = z.object(baseOfferFields).superRefine((data, ctx) => {
  if (data.maxParticipants < data.minParticipants) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['maxParticipants'],
      message: 'maxParticipants cannot be less than minParticipants',
    });
  }
  if (data.validUntil.getTime() <= data.validFrom.getTime()) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['validUntil'],
      message: 'validUntil must be after validFrom',
    });
  }
  if (data.validUntil.getTime() <= Date.now()) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['validUntil'],
      message: 'validUntil must be in the future',
    });
  }
  if (data.offerType === OFFER_TYPES.PERCENTAGE_DISCOUNT && data.discountPercent <= 0) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['discountPercent'],
      message: 'discountPercent must be greater than 0 for PERCENTAGE offers',
    });
  }
  if (data.offerType === OFFER_TYPES.FLAT_DISCOUNT && data.flatDiscountPaise <= 0) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['flatDiscountPaise'],
      message: 'flatDiscountPaise must be greater than 0 for FLAT offers',
    });
  }
});

export const updateOfferSchema = z.object(baseOfferFields).partial();

export const verifyOfferSchema = z.object({
  status: z.enum([OFFER_VERIFICATION_STATUSES.VERIFIED, OFFER_VERIFICATION_STATUSES.REJECTED]),
  note: z.string().trim().max(400).optional().default(''),
});
