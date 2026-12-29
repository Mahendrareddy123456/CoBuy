import { z } from 'zod';
import { CATEGORY_SLUGS, OFFER_TYPES } from '@cobuy/shared';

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

const customJoinItemSchema = z.object({
  title: z.string().trim().min(2).max(180),
  brand: z.string().trim().max(80).optional().default(''),
  pricePaise: z.number().int('pricePaise must be an integer in paise').positive(),
  selectedVariant: z.record(z.unknown()).optional().default({}),
});

export const joinPoolSchema = z
  .object({
    productId: objectIdString.optional(),
    customItem: customJoinItemSchema.optional(),
    quantity: z.number().int().min(1).max(20).optional().default(1),
    selectedVariant: z.record(z.unknown()).optional().default({}),
  })
  .refine((data) => Boolean(data.productId || data.customItem), {
    message: 'Provide either productId or customItem details to join this pool',
    path: ['productId'],
  });

export const createRequirementPoolSchema = z
  .object({
    title: z.string().trim().min(3).max(180),
    description: z.string().trim().max(1000).optional().default(''),
    categorySlug: z.string().trim().toLowerCase().min(2).max(40),
    retailer: z.string().trim().min(1, 'Retailer / store / cinema is required').max(100),
    brand: z.string().trim().max(80).optional().default(''),
    mallOrVenue: z.string().trim().max(120).optional().default(''),
    city: z.string().trim().min(2, 'City is required').max(80),
    offerType: z.enum(Object.values(OFFER_TYPES)),
    discountPercent: z.number().min(0).max(100).optional().default(0),
    flatDiscountPaise: z.number().int().min(0).optional().default(0),
    promoCode: z.string().trim().max(60).optional().default(''),
    itemTitle: z.string().trim().min(2, 'Item / ticket title is required').max(180),
    itemPricePaise: z.number().int('itemPricePaise must be an integer in paise').positive(),
    quantity: z.number().int().min(1).max(20).optional().default(1),
    minParticipants: z.number().int().min(2).max(50).optional().default(2),
    maxParticipants: z.number().int().min(2).max(50).optional().default(2),
    expiresAt: z.coerce.date(),
    selectedVariant: z.record(z.unknown()).optional().default({}),
    eyewearDetails: z
      .object({
        productType: z
          .enum(['eyeglasses', 'sunglasses', 'computer_glasses', 'frames', 'lens'])
          .default('eyeglasses'),
        frameShape: z.string().trim().min(1).max(60),
        frameMaterial: z.string().trim().max(60).optional().default(''),
        lensType: z.string().trim().max(80).optional().default(''),
        onePlusOneEligible: z.boolean().optional().default(true),
      })
      .optional(),
    fashionDetails: z
      .object({
        productType: z
          .enum(['mens_clothing', 'womens_clothing', 'shoes', 'bags', 'accessories'])
          .default('mens_clothing'),
        size: z.string().trim().min(1).max(30),
        color: z.string().trim().min(1).max(40),
        gender: z.enum(['men', 'women', 'unisex']).optional().default('unisex'),
      })
      .optional(),
    movieDetails: z
      .object({
        movieTitle: z.string().trim().min(1).max(140),
        cinemaChain: z.string().trim().min(1).max(80),
        theaterName: z.string().trim().min(1).max(120),
        showDate: z.coerce.date(),
        showTime: z.string().trim().min(1).max(20),
        seatCategory: z.string().trim().min(1).max(50),
        bogoEligible: z.boolean().optional().default(true),
        bookingExpiresAt: z.coerce.date().optional(),
      })
      .optional(),
  })
  .superRefine((data, ctx) => {
    if (data.maxParticipants < data.minParticipants) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['maxParticipants'],
        message: 'maxParticipants cannot be less than minParticipants',
      });
    }
    if (data.expiresAt.getTime() <= Date.now()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['expiresAt'],
        message: 'expiresAt must be in the future',
      });
    }
    if (data.categorySlug === CATEGORY_SLUGS.EYEWEAR && !data.eyewearDetails) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['eyewearDetails'],
        message: 'Eyewear frame details are required',
      });
    }
    if (data.categorySlug === CATEGORY_SLUGS.FASHION && !data.fashionDetails) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['fashionDetails'],
        message: 'Fashion size and color details are required',
      });
    }
    if (data.categorySlug === CATEGORY_SLUGS.MOVIES && !data.movieDetails) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['movieDetails'],
        message: 'Movie showtime and seat details are required',
      });
    }
  });

export const lockPoolSchema = z.object({
  paymentDeadlineMinutes: z.number().int().min(5).max(1440).optional().default(30),
  taxPaise: z.number().int().min(0).optional().default(0),
  shippingPaise: z.number().int().min(0).optional().default(0),
  platformFeePaise: z.number().int().min(0).optional().default(0),
});
