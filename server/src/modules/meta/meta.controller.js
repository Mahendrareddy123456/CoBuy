import { z } from 'zod';
import {
  CATEGORY_SLUGS,
  FULFILLMENT_MODES,
  OFFER_TYPES,
  POOL_STATUSES,
  calculatePoolPricing,
} from '@cobuy/shared';
import { getDatabaseStatus } from '../../config/db.js';
import { Category, Pool } from '../../models/index.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { ApiError } from '../../utils/ApiError.js';

const DEFAULT_CATEGORIES = [
  {
    slug: CATEGORY_SLUGS.EYEWEAR,
    name: 'Eyewear',
    description: 'Eyeglasses, sunglasses, computer glasses, frames, lenses, and 1+1 deals.',
    subcategories: ['Eyeglasses', 'Sunglasses', 'Computer Glasses', 'Frames', 'Lens Products'],
    fulfillmentMode: FULFILLMENT_MODES.SHIPPING,
    isPrimary: true,
  },
  {
    slug: CATEGORY_SLUGS.FASHION,
    name: 'Fashion',
    description: "Men's & women's clothing, shoes, bags, accessories, BOGO, and B2G1 offers.",
    subcategories: ["Men's Clothing", "Women's Clothing", 'Shoes', 'Bags', 'Accessories'],
    fulfillmentMode: FULFILLMENT_MODES.SHIPPING,
    isPrimary: true,
  },
  {
    slug: CATEGORY_SLUGS.MOVIES,
    name: 'Movies',
    description: 'Cinema tickets, BOGO movie offers, theater deals, and showtime pooling.',
    subcategories: ['Movie Tickets', 'BOGO Tickets', 'Theater Promos', 'Showtime Pools'],
    fulfillmentMode: FULFILLMENT_MODES.DIGITAL_TICKET,
    isPrimary: true,
  },
  {
    slug: CATEGORY_SLUGS.OTHERS,
    name: 'Others',
    description: 'General group-buying splits across dining, electronics, travel, subscriptions, and more.',
    subcategories: ['Dining', 'Electronics', 'Travel', 'Subscriptions', 'Events'],
    fulfillmentMode: FULFILLMENT_MODES.SHIPPING,
    isPrimary: true,
  },
];

const FUTURE_CATEGORIES = [
  { slug: CATEGORY_SLUGS.RESTAURANTS, name: 'Restaurants', isPrimary: false, comingSoon: true },
  { slug: CATEGORY_SLUGS.ELECTRONICS, name: 'Electronics', isPrimary: false, comingSoon: true },
  { slug: CATEGORY_SLUGS.TRAVEL, name: 'Travel', isPrimary: false, comingSoon: true },
  { slug: CATEGORY_SLUGS.ENTERTAINMENT, name: 'Entertainment', isPrimary: false, comingSoon: true },
];

export const getOverview = asyncHandler(async (_req, res) => {
  const db = getDatabaseStatus();

  // Never fabricate metrics: return real DB aggregates when connected, or honest zeros otherwise.
  let livePoolCount = 0;
  let verifiedSavingsPaise = 0;
  let categoryCounts = {};
  let categories = DEFAULT_CATEGORIES;

  if (db.state === 'connected') {
    const [activePools, savingsAgg, dbCategories] = await Promise.all([
      Pool.countDocuments({
        status: { $in: [POOL_STATUSES.OPEN, POOL_STATUSES.FULL, POOL_STATUSES.AWAITING_PAYMENT] },
        expiresAt: { $gt: new Date() },
      }),
      Pool.aggregate([
        {
          $match: {
            status: {
              $in: [POOL_STATUSES.CONFIRMED, POOL_STATUSES.IN_FULFILLMENT, POOL_STATUSES.COMPLETED],
            },
            'pricingSnapshot.totalDiscountPaise': { $gt: 0 },
          },
        },
        {
          $group: {
            _id: null,
            totalSavingsPaise: { $sum: '$pricingSnapshot.totalDiscountPaise' },
          },
        },
      ]),
      Category.find({ isActive: true }).sort({ displayOrder: 1 }).lean(),
    ]);

    const perCategory = await Pool.aggregate([
      {
        $match: {
          status: { $in: [POOL_STATUSES.OPEN, POOL_STATUSES.FULL] },
          expiresAt: { $gt: new Date() },
        },
      },
      { $group: { _id: '$categorySlug', count: { $sum: 1 } } },
    ]);

    livePoolCount = activePools;
    verifiedSavingsPaise = savingsAgg[0]?.totalSavingsPaise ?? 0;
    categoryCounts = Object.fromEntries(perCategory.map((item) => [item._id, item.count]));
    if (dbCategories.length > 0) {
      categories = dbCategories;
    }
  }

  res.status(200).json({
    success: true,
    data: {
      dataSource: db.state === 'connected' ? 'mongodb' : 'offline_empty',
      databaseConnected: db.state === 'connected',
      stats: {
        livePoolCount,
        verifiedSavingsPaise,
        categoryCounts,
      },
      categories,
      extensibleCategories: FUTURE_CATEGORIES,
    },
  });
});

const pricingInputSchema = z.object({
  offerType: z.enum(Object.values(OFFER_TYPES)),
  discountPercent: z.number().min(0).max(100).optional().default(0),
  flatDiscountPaise: z.number().int().min(0).optional().default(0),
  maxDiscountPaise: z.number().int().min(0).nullable().optional().default(null),
  taxPaise: z.number().int().min(0).optional().default(0),
  shippingPaise: z.number().int().min(0).optional().default(0),
  platformFeePaise: z.number().int().min(0).optional().default(0),
  items: z
    .array(
      z.object({
        participantKey: z.string().min(1).max(64).optional(),
        label: z.string().min(1).max(80).optional(),
        originalValuePaise: z.number().int().min(0),
      })
    )
    .min(1)
    .max(50),
});

export const calculatePricingPreview = asyncHandler(async (req, res) => {
  const parsed = pricingInputSchema.safeParse(req.body);
  if (!parsed.success) {
    throw ApiError.badRequest(
      'Invalid pricing calculation payload',
      parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      'VALIDATION_ERROR'
    );
  }

  const result = calculatePoolPricing(parsed.data);

  res.status(200).json({
    success: true,
    data: result,
    note: 'Preview calculation only. Authoritative pricing snapshots are locked server-side at pool confirmation.',
  });
});
