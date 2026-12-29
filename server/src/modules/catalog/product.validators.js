import { z } from 'zod';
import { CATEGORY_SLUGS, FULFILLMENT_MODES } from '@cobuy/shared';

export const createCategorySchema = z.object({
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]+$/, 'Slug must contain only lowercase letters, numbers, and hyphens')
    .min(2)
    .max(40),
  name: z.string().trim().min(2).max(60),
  description: z.string().trim().max(400).optional().default(''),
  icon: z.string().trim().max(40).optional().default('tag'),
  subcategories: z.array(z.string().trim().min(1).max(60)).max(25).optional().default([]),
  fulfillmentMode: z.enum(Object.values(FULFILLMENT_MODES)).default(FULFILLMENT_MODES.SHIPPING),
  attributeSchemaKey: z.string().trim().min(1).max(40).optional().default('generic'),
  displayOrder: z.number().int().min(0).max(999).optional().default(0),
  isActive: z.boolean().optional().default(true),
});

export const updateCategorySchema = createCategorySchema.partial().omit({ slug: true });

export const eyewearDetailsSchema = z.object({
  productType: z.enum(['eyeglasses', 'sunglasses', 'computer_glasses', 'frames', 'lens']),
  frameShape: z.string().trim().min(1, 'Frame shape is required').max(60),
  frameMaterial: z.string().trim().max(60).optional().default(''),
  frameSize: z.string().trim().max(40).optional().default(''),
  lensType: z.string().trim().max(80).optional().default(''),
  lensPowerSupported: z.boolean().optional().default(true),
  onePlusOneEligible: z.boolean().optional().default(false),
});

export const fashionDetailsSchema = z.object({
  productType: z.enum(['mens_clothing', 'womens_clothing', 'shoes', 'bags', 'accessories']),
  size: z.string().trim().min(1, 'Size is required').max(30),
  color: z.string().trim().min(1, 'Color is required').max(40),
  material: z.string().trim().max(60).optional().default(''),
  gender: z.enum(['men', 'women', 'unisex']).optional().default('unisex'),
  sku: z.string().trim().max(60).optional().default(''),
});

export const movieDetailsSchema = z
  .object({
    movieTitle: z.string().trim().min(1, 'Movie title is required').max(140),
    cinemaChain: z.string().trim().min(1, 'Cinema chain is required').max(80),
    theaterName: z.string().trim().min(1, 'Theater name is required').max(120),
    screen: z.string().trim().max(40).optional().default(''),
    showDate: z.coerce.date(),
    showTime: z.string().trim().min(1, 'Show time is required').max(20),
    seatCategory: z.string().trim().min(1, 'Seat category is required').max(50),
    language: z.string().trim().max(40).optional().default(''),
    format: z.string().trim().max(20).optional().default('2D'),
    bogoEligible: z.boolean().optional().default(false),
    bookingExpiresAt: z.coerce.date(),
  })
  .refine((data) => data.bookingExpiresAt.getTime() > Date.now(), {
    message: 'bookingExpiresAt must be in the future',
    path: ['bookingExpiresAt'],
  });

const imageSchema = z.object({
  url: z.string().url('Image URL must be a valid URL'),
  publicId: z.string().max(200).optional().default(''),
  alt: z.string().max(160).optional().default(''),
});

const baseProductFields = {
  title: z.string().trim().min(2).max(180),
  description: z.string().trim().max(2000).optional().default(''),
  categorySlug: z.string().trim().toLowerCase().min(2).max(40),
  brand: z.string().trim().min(1).max(80),
  retailer: z.string().trim().min(1).max(100),
  mallOrVenue: z.string().trim().max(120).optional().default(''),
  city: z.string().trim().min(2).max(80),
  pricePaise: z.number().int('pricePaise must be an integer in paise').min(0),
  stockQuantity: z.number().int().min(0).max(100000).default(1),
  images: z.array(imageSchema).max(10).optional().default([]),
  variants: z.array(z.record(z.unknown())).max(50).optional().default([]),
  eyewearDetails: eyewearDetailsSchema.optional(),
  fashionDetails: fashionDetailsSchema.optional(),
  movieDetails: movieDetailsSchema.optional(),
  extensibleAttributes: z.record(z.unknown()).optional().default({}),
  isActive: z.boolean().optional().default(true),
};

export const createProductSchema = z.object(baseProductFields).superRefine((data, ctx) => {
  if (data.categorySlug === CATEGORY_SLUGS.EYEWEAR && !data.eyewearDetails) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['eyewearDetails'],
      message: 'eyewearDetails is required for eyewear products',
    });
  }
  if (data.categorySlug === CATEGORY_SLUGS.FASHION && !data.fashionDetails) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['fashionDetails'],
      message: 'fashionDetails is required for fashion products',
    });
  }
  if (data.categorySlug === CATEGORY_SLUGS.MOVIES && !data.movieDetails) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['movieDetails'],
      message: 'movieDetails is required for movie ticket products',
    });
  }
});

export const updateProductSchema = z.object(baseProductFields).partial().omit({
  categorySlug: true,
});

export function toSlug(text) {
  return String(text)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
}
