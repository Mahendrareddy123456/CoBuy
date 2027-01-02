import crypto from 'node:crypto';
import mongoose from 'mongoose';
import {
  CANCELLATION_REASONS,
  CANCELLATION_STATUSES,
  CANCELLATION_TARGET_TYPES,
  CATEGORY_SLUGS,
  formatINR,
  OFFER_VERIFICATION_STATUSES,
  PARTICIPANT_STATUSES,
  PAYMENT_STATUSES,
  POOL_STATUSES,
  POOL_TRANSITIONS,
  USER_ROLES,
} from '@cobuy/shared';
import {
  CancellationRequest,
  Category,
  InventoryReservation,
  Offer,
  Payment,
  Pool,
  PoolEvent,
  PoolMessage,
  PoolParticipant,
  Product,
  Refund,
  User,
} from '../../models/index.js';
import {
  ACTIVE_REFUND_STATUSES,
  evaluatePoolCancellationEligibility,
} from '../../services/cancellation.service.js';
import { ApiError } from '../../utils/ApiError.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { runInTransaction, withSession } from '../../utils/transaction.js';
import { computePoolPricing } from '../../services/pricing.service.js';
import { emitToPool, SOCKET_EVENTS } from '../../sockets/index.js';
import { recordAuditLog } from '../../services/audit.service.js';
import { buildPoolPath, notifyUsers } from '../../services/notification.service.js';
import { removePoolCascade } from '../../services/poolCleanup.service.js';
import {
  createPoolSchema,
  createRequirementPoolSchema,
  joinPoolSchema,
  lockPoolSchema,
} from './pool.validators.js';
import { toSlug } from '../catalog/product.validators.js';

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

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function assertValidTransition(fromStatus, toStatus) {
  const allowed = POOL_TRANSITIONS[fromStatus] || [];
  if (!allowed.includes(toStatus)) {
    throw ApiError.conflict(
      `Invalid pool status transition: ${fromStatus} -> ${toStatus}`,
      'INVALID_POOL_TRANSITION'
    );
  }
}

async function getActiveReservedQuantity(productId, session) {
  // Expire stale holds opportunistically so abandoned reservations never block real buyers.
  if (typeof InventoryReservation.updateMany === 'function') {
    await withSession(
      InventoryReservation.updateMany(
        {
          productId,
          status: 'RESERVED',
          expiresAt: { $lte: new Date() },
        },
        { $set: { status: 'EXPIRED' } }
      ),
      session
    ).catch(() => {});
  }

  const activeHolds = await withSession(
    InventoryReservation.find({
      productId,
      status: 'RESERVED',
      expiresAt: { $gt: new Date() },
    }).select('quantity'),
    session
  );

  if (!Array.isArray(activeHolds)) return 0;
  return activeHolds.reduce((sum, hold) => sum + (hold.quantity || 0), 0);
}

async function validateProductEligibility({ product, offer, quantity, session = null }) {
  if (!product || !product.isActive) {
    throw ApiError.badRequest('Selected product is unavailable', null, 'PRODUCT_UNAVAILABLE');
  }
  if (product.categorySlug !== offer.categorySlug) {
    throw ApiError.badRequest(
      `Product category (${product.categorySlug}) does not match offer category (${offer.categorySlug})`,
      null,
      'CATEGORY_MISMATCH'
    );
  }
  if (
    product.categorySlug === CATEGORY_SLUGS.MOVIES &&
    product.movieDetails?.bookingExpiresAt &&
    new Date(product.movieDetails.bookingExpiresAt).getTime() <= Date.now()
  ) {
    throw ApiError.conflict('Movie ticket booking window has expired', 'BOOKING_EXPIRED');
  }

  const reservedQty = await getActiveReservedQuantity(product._id, session);
  const availableStock = Math.max(0, product.stockQuantity - reservedQty);
  if (availableStock < quantity) {
    throw ApiError.conflict(
      `Insufficient stock/tickets available (requested ${quantity}, available ${availableStock}, reserved ${reservedQty})`,
      'INSUFFICIENT_STOCK'
    );
  }
}

async function enrichPoolCards(pools) {
  if (pools.length === 0) return [];
  const creatorIds = [...new Set(pools.map((p) => String(p.creatorId)))];
  const offerIds = [...new Set(pools.map((p) => String(p.offerId)))];

  const [creators, offers] = await Promise.all([
    User.find({ _id: { $in: creatorIds } }).select('name isOfferHolderVerified').lean(),
    Offer.find({ _id: { $in: offerIds } }).select('title offerType discountPercent verificationStatus').lean(),
  ]);

  const creatorMap = new Map(creators.map((u) => [String(u._id), u]));
  const offerMap = new Map(offers.map((o) => [String(o._id), o]));

  return pools.map((pool) => {
    const creator = creatorMap.get(String(pool.creatorId));
    const offer = offerMap.get(String(pool.offerId));
    const availableSlots = Math.max(0, pool.maxParticipants - pool.currentParticipants);
    const estimatedPerParticipantPaise =
      pool.currentParticipants > 0
        ? Math.round(
            Math.max(0, (pool.estimatedOriginalTotalPaise || 0) - (pool.estimatedSavingsPaise || 0)) /
              pool.currentParticipants
          )
        : 0;

    return {
      ...pool,
      availableSlots,
      estimatedPerParticipantPaise,
      creator: creator
        ? {
            id: String(creator._id),
            name: creator.name,
            isOfferHolderVerified: Boolean(creator.isOfferHolderVerified),
          }
        : null,
      offer: offer
        ? {
            id: String(offer._id),
            title: offer.title,
            offerType: offer.offerType,
            discountPercent: offer.discountPercent,
            verificationStatus: offer.verificationStatus,
          }
        : null,
    };
  });
}

/**
 * Public Live Feed search with pagination, sorting, and multi-attribute filtering.
 */
export const listPools = asyncHandler(async (req, res) => {
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 12));
  const skip = (page - 1) * limit;

  const filter = {
    status: { $in: [POOL_STATUSES.OPEN, POOL_STATUSES.FULL, POOL_STATUSES.AWAITING_PAYMENT] },
    expiresAt: { $gt: new Date() },
  };

  if (req.query.category && req.query.category !== 'all') {
    filter.categorySlug = String(req.query.category).trim().toLowerCase();
  }
  const city = req.query.city || req.query.location;
  if (city && city !== 'All Locations') {
    filter.city = new RegExp(`^${escapeRegex(String(city).trim())}$`, 'i');
  }
  if (req.query.verifiedOnly === 'true') {
    filter.verifiedOfferHolder = true;
  }
  if (req.query.availableSlotsOnly === 'true') {
    filter.status = POOL_STATUSES.OPEN;
  }
  if (req.query.offerType && req.query.offerType !== 'all') {
    const matchingOffers = await Offer.find({ offerType: String(req.query.offerType) })
      .select('_id')
      .lean();
    filter.offerId = { $in: matchingOffers.map((o) => o._id) };
  }
  if (req.query.maxBudgetPaise !== undefined && req.query.maxBudgetPaise !== '') {
    const maxBudget = Number(req.query.maxBudgetPaise);
    if (Number.isSafeInteger(maxBudget) && maxBudget >= 0) {
      filter.estimatedOriginalTotalPaise = { $lte: maxBudget * 10 };
    }
  }
  if (req.query.q && String(req.query.q).trim()) {
    const rx = new RegExp(escapeRegex(String(req.query.q).trim()), 'i');
    const matchingCreators = await User.find({ name: rx }).select('_id').lean();
    filter.$or = [
      { title: rx },
      { retailer: rx },
      { brand: rx },
      { mallOrVenue: rx },
      { creatorId: { $in: matchingCreators.map((u) => u._id) } },
    ];
  }

  const sortMap = {
    expiring_soon: { expiresAt: 1 },
    newest: { createdAt: -1 },
    highest_savings: { estimatedSavingsPaise: -1 },
    lowest_contribution: { estimatedOriginalTotalPaise: 1 },
  };
  const sort = sortMap[req.query.sort] || sortMap.expiring_soon;

  const [rawPools, total] = await Promise.all([
    Pool.find(filter).sort(sort).skip(skip).limit(limit).lean(),
    Pool.countDocuments(filter),
  ]);

  let pools = await enrichPoolCards(rawPools);
  if (req.query.maxBudgetPaise !== undefined && req.query.maxBudgetPaise !== '') {
    const maxBudget = Number(req.query.maxBudgetPaise);
    if (Number.isSafeInteger(maxBudget) && maxBudget >= 0) {
      pools = pools.filter((p) => p.estimatedPerParticipantPaise <= maxBudget);
    }
  }

  res.status(200).json({
    success: true,
    data: {
      pools,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    },
  });
});

export const listMyPools = asyncHandler(async (req, res) => {
  const participations = await PoolParticipant.find({ userId: req.user._id })
    .select('poolId status isCreator pricingSnapshot')
    .lean();
  const poolIds = participations.map((p) => p.poolId);
  const pools = await Pool.find({
    $and: [
      { $or: [{ _id: { $in: poolIds } }, { creatorId: req.user._id }] },
      { status: { $ne: POOL_STATUSES.COMPLETED } },
    ],
  })
    .sort({ createdAt: -1 })
    .lean();

  const enriched = await enrichPoolCards(pools);
  res.status(200).json({
    success: true,
    data: { pools: enriched, participations },
  });
});

export const getPoolDetail = asyncHandler(async (req, res) => {
  const key = String(req.params.idOrCode || '').trim();
  const query = mongoose.isValidObjectId(key) ? { _id: key } : { shareCode: key.toUpperCase() };

  const pool = await Pool.findOne(query).lean();
  if (!pool) {
    throw ApiError.notFound('Pool not found', 'POOL_NOT_FOUND');
  }

  const [participants, events, offer, [enriched]] = await Promise.all([
    PoolParticipant.find({ poolId: pool._id }).sort({ joinedAt: 1 }).lean(),
    PoolEvent.find({ poolId: pool._id }).sort({ createdAt: -1 }).limit(30).lean(),
    Offer.findById(pool.offerId).lean(),
    enrichPoolCards([pool]),
  ]);

  const previewPricing =
    offer && participants.length > 0 ? computePoolPricing({ offer, participants }) : null;

  res.status(200).json({
    success: true,
    data: {
      pool: enriched,
      offer,
      participants,
      events,
      previewPricing,
    },
  });
});

export const createPool = asyncHandler(async (req, res) => {
  const data = parseOrThrow(createPoolSchema, req.body);

  const result = await runInTransaction(async (session) => {
    const offer = await withSession(Offer.findById(data.offerId), session);
    if (!offer || !offer.isActive) {
      throw ApiError.badRequest('Offer not found or inactive', null, 'INVALID_OFFER');
    }
    if (offer.verificationStatus !== OFFER_VERIFICATION_STATUSES.VERIFIED) {
      throw ApiError.badRequest(
        'Only verified offers can be used to create a pool',
        null,
        'OFFER_NOT_VERIFIED'
      );
    }
    if (new Date(offer.validUntil).getTime() <= Date.now()) {
      throw ApiError.conflict('Offer has expired', 'OFFER_EXPIRED');
    }
    if (data.expiresAt.getTime() > new Date(offer.validUntil).getTime()) {
      throw ApiError.badRequest(
        'Pool expiration cannot exceed offer validity window',
        null,
        'INVALID_EXPIRATION'
      );
    }
    if (offer.maxParticipants && data.maxParticipants > offer.maxParticipants) {
      throw ApiError.badRequest(
        `Pool maxParticipants (${data.maxParticipants}) cannot exceed offer limit (${offer.maxParticipants})`,
        null,
        'OFFER_CAPACITY_EXCEEDED'
      );
    }
    if (offer.minParticipants && data.minParticipants < offer.minParticipants) {
      throw ApiError.badRequest(
        `Pool minParticipants (${data.minParticipants}) cannot be below offer minimum (${offer.minParticipants})`,
        null,
        'OFFER_MIN_NOT_MET'
      );
    }

    const product = await withSession(Product.findById(data.productId), session);
    await validateProductEligibility({ product, offer, quantity: data.quantity, session });

    const category = await withSession(
      Category.findOne({ slug: offer.categorySlug, isActive: true }),
      session
    );
    if (!category) {
      throw ApiError.badRequest('Category not active', null, 'INVALID_CATEGORY');
    }

    const shareCode = crypto.randomBytes(4).toString('hex').toUpperCase();
    const originalTotal = product.pricePaise * data.quantity;

    const pool = await Pool.create({
      shareCode,
      title: data.title,
      description: data.description,
      creatorId: req.user._id,
      categoryId: category._id,
      categorySlug: offer.categorySlug,
      offerId: offer._id,
      retailer: offer.retailer,
      brand: offer.brand || product.brand,
      mallOrVenue: data.mallOrVenue || offer.mallOrVenue || product.mallOrVenue || '',
      city: data.city || product.city || offer.city || 'Unknown',
      status: POOL_STATUSES.OPEN,
      minParticipants: data.minParticipants,
      maxParticipants: data.maxParticipants,
      currentParticipants: 1,
      expiresAt: data.expiresAt,
      estimatedOriginalTotalPaise: originalTotal,
      estimatedSavingsPaise: 0,
      verifiedOfferHolder: Boolean(req.user.isOfferHolderVerified),
    });

    const participant = await PoolParticipant.create({
      poolId: pool._id,
      userId: req.user._id,
      productId: product._id,
      quantity: data.quantity,
      selectedVariant: data.selectedVariant,
      originalValuePaise: product.pricePaise,
      status: PARTICIPANT_STATUSES.JOINED,
      isCreator: true,
    });

    await InventoryReservation.create({
      poolId: pool._id,
      participantId: participant._id,
      productId: product._id,
      quantity: data.quantity,
      status: 'RESERVED',
      expiresAt: data.expiresAt,
    });

    await PoolEvent.create({
      poolId: pool._id,
      eventType: 'POOL_CREATED',
      actorId: req.user._id,
      toStatus: POOL_STATUSES.OPEN,
      metadata: { shareCode, productId: String(product._id) },
    });

    return { pool, participant };
  });

  emitToPool(String(result.pool._id), SOCKET_EVENTS.CAPACITY_UPDATED, {
    poolId: String(result.pool._id),
    currentParticipants: 1,
    maxParticipants: result.pool.maxParticipants,
    status: result.pool.status,
  });

  res.status(201).json({
    success: true,
    data: result,
  });
});

/**
 * Allows any authenticated customer to post their own split requirement directly
 * without waiting for an admin-pre-created product or pre-verified offer.
 * Honest trust: offer starts as PENDING_REVIEW and verifiedOfferHolder is false
 * until explicitly verified by an administrator.
 */
export const createRequirementPool = asyncHandler(async (req, res) => {
  const data = parseOrThrow(createRequirementPoolSchema, req.body);

  const result = await runInTransaction(async (session) => {
    const category = await withSession(
      Category.findOne({ slug: data.categorySlug, isActive: true }),
      session
    );
    if (!category) {
      throw ApiError.badRequest(
        `Unknown or inactive category: ${data.categorySlug}`,
        null,
        'INVALID_CATEGORY'
      );
    }

    const offer = await Offer.create({
      title: data.title,
      description: data.description,
      offerType: data.offerType,
      categorySlug: data.categorySlug,
      retailer: data.retailer,
      brand: data.brand || '',
      mallOrVenue: data.mallOrVenue || '',
      city: data.city,
      promoCode: data.promoCode || '',
      discountPercent: data.discountPercent || 0,
      flatDiscountPaise: data.flatDiscountPaise || 0,
      minParticipants: data.minParticipants,
      maxParticipants: data.maxParticipants,
      validFrom: new Date(),
      validUntil: data.expiresAt,
      verificationStatus: OFFER_VERIFICATION_STATUSES.PENDING_REVIEW,
      isActive: true,
      createdBy: req.user._id,
    });

    const uniqueSuffix = crypto.randomBytes(3).toString('hex');
    const moviePayload = data.movieDetails
      ? {
          ...data.movieDetails,
          bookingExpiresAt: data.movieDetails.bookingExpiresAt || data.expiresAt,
        }
      : undefined;

    const product = await Product.create({
      title: data.itemTitle,
      slug: `${toSlug(data.itemTitle)}-${uniqueSuffix}`,
      description: data.description,
      categoryId: category._id,
      categorySlug: data.categorySlug,
      brand: data.brand || data.retailer,
      retailer: data.retailer,
      mallOrVenue: data.mallOrVenue || '',
      city: data.city,
      pricePaise: data.itemPricePaise,
      stockQuantity: Math.max(data.quantity, data.maxParticipants),
      eyewearDetails: data.eyewearDetails,
      fashionDetails: data.fashionDetails,
      movieDetails: moviePayload,
      isActive: true,
      createdBy: req.user._id,
    });

    const shareCode = crypto.randomBytes(4).toString('hex').toUpperCase();
    const originalTotal = product.pricePaise * data.quantity;

    const pool = await Pool.create({
      shareCode,
      title: data.title,
      description: data.description,
      creatorId: req.user._id,
      categoryId: category._id,
      categorySlug: data.categorySlug,
      offerId: offer._id,
      retailer: data.retailer,
      brand: data.brand || product.brand,
      mallOrVenue: data.mallOrVenue || '',
      city: data.city,
      status: POOL_STATUSES.OPEN,
      minParticipants: data.minParticipants,
      maxParticipants: data.maxParticipants,
      currentParticipants: 1,
      expiresAt: data.expiresAt,
      estimatedOriginalTotalPaise: originalTotal,
      estimatedSavingsPaise: 0,
      verifiedOfferHolder: false,
    });

    const participant = await PoolParticipant.create({
      poolId: pool._id,
      userId: req.user._id,
      productId: product._id,
      quantity: data.quantity,
      selectedVariant: data.selectedVariant || {},
      originalValuePaise: product.pricePaise,
      status: PARTICIPANT_STATUSES.JOINED,
      isCreator: true,
    });

    await InventoryReservation.create({
      poolId: pool._id,
      participantId: participant._id,
      productId: product._id,
      quantity: data.quantity,
      status: 'RESERVED',
      expiresAt: data.expiresAt,
    });

    await PoolEvent.create({
      poolId: pool._id,
      eventType: 'POOL_CREATED',
      actorId: req.user._id,
      toStatus: POOL_STATUSES.OPEN,
      metadata: { shareCode, mode: 'CUSTOMER_REQUIREMENT' },
    });

    return { pool, offer, product, participant };
  });

  emitToPool(String(result.pool._id), SOCKET_EVENTS.CAPACITY_UPDATED, {
    poolId: String(result.pool._id),
    currentParticipants: 1,
    maxParticipants: result.pool.maxParticipants,
    status: result.pool.status,
  });

  res.status(201).json({
    success: true,
    data: result,
  });
});

export const joinPool = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    throw ApiError.badRequest('Invalid pool id', null, 'INVALID_ID');
  }
  const data = parseOrThrow(joinPoolSchema, req.body);

  const result = await runInTransaction(async (session) => {
    const existingPool = await withSession(Pool.findById(id), session);
    if (!existingPool) {
      throw ApiError.notFound('Pool not found', 'POOL_NOT_FOUND');
    }
    if (existingPool.status !== POOL_STATUSES.OPEN) {
      throw ApiError.conflict(`Pool is not open for joining (status: ${existingPool.status})`, 'POOL_NOT_OPEN');
    }
    if (new Date(existingPool.expiresAt).getTime() <= Date.now()) {
      throw ApiError.conflict('Pool has expired', 'POOL_EXPIRED');
    }

    // Prevent duplicate participation
    const duplicate = await withSession(
      PoolParticipant.findOne({ poolId: existingPool._id, userId: req.user._id }),
      session
    );
    if (duplicate && duplicate.status !== PARTICIPANT_STATUSES.CANCELLED) {
      throw ApiError.conflict('You have already joined this pool', 'DUPLICATE_PARTICIPATION');
    }

    const offer = await withSession(Offer.findById(existingPool.offerId), session);
    let product;
    if (data.productId) {
      product = await withSession(Product.findById(data.productId), session);
      await validateProductEligibility({ product, offer, quantity: data.quantity, session });
    } else {
      // Customer joins by posting their own matching item/ticket requirement
      const ci = data.customItem;
      const suffix = crypto.randomBytes(3).toString('hex');
      const hostParticipant = await withSession(
        PoolParticipant.findOne({ poolId: existingPool._id, isCreator: true }),
        session
      );
      const hostProduct = hostParticipant
        ? await withSession(Product.findById(hostParticipant.productId), session)
        : null;

      product = await Product.create({
        title: ci.title,
        slug: `${toSlug(ci.title)}-${suffix}`,
        categoryId: existingPool.categoryId,
        categorySlug: existingPool.categorySlug,
        brand: ci.brand || existingPool.brand || existingPool.retailer,
        retailer: existingPool.retailer,
        mallOrVenue: existingPool.mallOrVenue || '',
        city: existingPool.city,
        pricePaise: ci.pricePaise,
        stockQuantity: Math.max(1, data.quantity),
        eyewearDetails:
          existingPool.categorySlug === CATEGORY_SLUGS.EYEWEAR
            ? {
                productType: hostProduct?.eyewearDetails?.productType || 'eyeglasses',
                frameShape:
                  ci.selectedVariant?.frameShape ||
                  hostProduct?.eyewearDetails?.frameShape ||
                  'Custom',
              }
            : undefined,
        fashionDetails:
          existingPool.categorySlug === CATEGORY_SLUGS.FASHION
            ? {
                productType: hostProduct?.fashionDetails?.productType || 'mens_clothing',
                size: ci.selectedVariant?.size || hostProduct?.fashionDetails?.size || 'Standard',
                color: ci.selectedVariant?.color || hostProduct?.fashionDetails?.color || 'Standard',
              }
            : undefined,
        movieDetails:
          existingPool.categorySlug === CATEGORY_SLUGS.MOVIES
            ? {
                movieTitle: hostProduct?.movieDetails?.movieTitle || ci.title,
                cinemaChain: hostProduct?.movieDetails?.cinemaChain || existingPool.retailer,
                theaterName: hostProduct?.movieDetails?.theaterName || existingPool.mallOrVenue || 'TBD',
                showDate: hostProduct?.movieDetails?.showDate || existingPool.expiresAt,
                showTime: hostProduct?.movieDetails?.showTime || '19:00',
                seatCategory:
                  ci.selectedVariant?.seatCategory ||
                  hostProduct?.movieDetails?.seatCategory ||
                  'Regular',
                bookingExpiresAt: existingPool.expiresAt,
              }
            : undefined,
        isActive: true,
        createdBy: req.user._id,
      });
    }

    // Atomic capacity guard preventing race-condition over-booking
    const updatedPool = await Pool.findOneAndUpdate(
      {
        _id: existingPool._id,
        status: POOL_STATUSES.OPEN,
        $expr: { $lt: ['$currentParticipants', '$maxParticipants'] },
      },
      { $inc: { currentParticipants: 1, version: 1 } },
      { new: true, ...(session ? { session } : {}) }
    );
    if (!updatedPool) {
      throw ApiError.conflict('Pool is already full', 'POOL_FULL');
    }

    const participant = await PoolParticipant.create({
      poolId: updatedPool._id,
      userId: req.user._id,
      productId: product._id,
      quantity: data.quantity,
      selectedVariant: data.selectedVariant,
      originalValuePaise: product.pricePaise,
      status: PARTICIPANT_STATUSES.JOINED,
      isCreator: false,
    });

    await InventoryReservation.create({
      poolId: updatedPool._id,
      participantId: participant._id,
      productId: product._id,
      quantity: data.quantity,
      status: 'RESERVED',
      expiresAt: updatedPool.expiresAt,
    });

    const allParticipants = await withSession(
      PoolParticipant.find({ poolId: updatedPool._id }),
      session
    );
    const pricing = computePoolPricing({ offer, participants: allParticipants });

    if (pricing) {
      updatedPool.estimatedOriginalTotalPaise = pricing.totalOriginalPaise;
      updatedPool.estimatedSavingsPaise = pricing.totalSavingsPaise;
    }

    const becameFull = updatedPool.currentParticipants >= updatedPool.maxParticipants;
    if (becameFull) {
      updatedPool.status = POOL_STATUSES.FULL;
    }
    await updatedPool.save();

    await PoolEvent.create({
      poolId: updatedPool._id,
      eventType: 'PARTICIPANT_JOINED',
      actorId: req.user._id,
      fromStatus: POOL_STATUSES.OPEN,
      toStatus: updatedPool.status,
      metadata: {
        participantId: String(participant._id),
        currentParticipants: updatedPool.currentParticipants,
      },
    });

    return { pool: updatedPool, participant, pricing, allParticipants, becameFull };
  });

  emitToPool(String(result.pool._id), SOCKET_EVENTS.PARTICIPANT_JOINED, {
    poolId: String(result.pool._id),
    currentParticipants: result.pool.currentParticipants,
    maxParticipants: result.pool.maxParticipants,
    status: result.pool.status,
  });

  const poolPath = buildPoolPath(result.pool);
  await notifyUsers({
    userIds: [result.pool.creatorId],
    excludeUserIds: [req.user._id],
    type: 'PARTICIPANT_JOINED',
    title: `New partner joined: ${result.pool.title}`,
    message: `${req.user.name || 'A customer'} joined your split (${result.pool.currentParticipants}/${result.pool.maxParticipants} participants).`,
    ctaLabel: 'View Split',
    ctaPath: poolPath,
    details: [
      { label: 'Retailer', value: result.pool.retailer },
      { label: 'Participants', value: `${result.pool.currentParticipants}/${result.pool.maxParticipants}` },
    ],
    data: { poolId: String(result.pool._id), shareCode: result.pool.shareCode || '' },
  });

  if (result.becameFull) {
    emitToPool(String(result.pool._id), SOCKET_EVENTS.POOL_FULL, {
      poolId: String(result.pool._id),
      currentParticipants: result.pool.currentParticipants,
      maxParticipants: result.pool.maxParticipants,
    });
    const activeIds = (result.allParticipants || [])
      .filter((p) => p.status !== PARTICIPANT_STATUSES.CANCELLED)
      .map((p) => p.userId);
    await notifyUsers({
      userIds: activeIds,
      type: 'POOL_FULL',
      title: `Split full: ${result.pool.title}`,
      message: `All ${result.pool.maxParticipants} slots are filled for ${result.pool.title}. The pool creator can now lock the split to begin payments.`,
      ctaLabel: 'Open Split',
      ctaPath: poolPath,
      details: [
        { label: 'Retailer', value: result.pool.retailer },
        { label: 'Slots Filled', value: `${result.pool.currentParticipants}/${result.pool.maxParticipants}` },
      ],
      data: { poolId: String(result.pool._id), shareCode: result.pool.shareCode || '' },
    });
  }

  res.status(201).json({
    success: true,
    data: {
      pool: result.pool,
      participant: result.participant,
      pricing: result.pricing,
    },
  });
});

/**
 * Locks a pool and captures immutable integer-paise pricing snapshots
 * on both Pool and every active PoolParticipant (Phase 6 integration).
 */
export const lockPool = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    throw ApiError.badRequest('Invalid pool id', null, 'INVALID_ID');
  }
  const data = parseOrThrow(lockPoolSchema, req.body || {});

  const result = await runInTransaction(async (session) => {
    const pool = await withSession(Pool.findById(id), session);
    if (!pool) {
      throw ApiError.notFound('Pool not found', 'POOL_NOT_FOUND');
    }

    const isCreator = String(pool.creatorId) === String(req.user._id);
    if (!isCreator) {
      throw ApiError.forbidden('Only the pool creator can lock this pool');
    }

    assertValidTransition(pool.status, POOL_STATUSES.LOCKED);

    if (pool.currentParticipants < pool.minParticipants) {
      throw ApiError.conflict(
        `Pool requires at least ${pool.minParticipants} participants before locking`,
        'MIN_PARTICIPANTS_NOT_MET'
      );
    }

    const offer = await withSession(Offer.findById(pool.offerId), session);
    const participants = await withSession(PoolParticipant.find({ poolId: pool._id }), session);
    const pricing = computePoolPricing({
      offer,
      participants,
      taxPaise: data.taxPaise,
      shippingPaise: data.shippingPaise,
      platformFeePaise: data.platformFeePaise,
    });

    const now = new Date();
    const paymentDeadlineAt = new Date(now.getTime() + data.paymentDeadlineMinutes * 60_000);
    const prevStatus = pool.status;

    pool.status = POOL_STATUSES.AWAITING_PAYMENT;
    pool.lockedAt = now;
    pool.paymentDeadlineAt = paymentDeadlineAt;
    pool.estimatedOriginalTotalPaise = pricing.totalOriginalPaise;
    pool.estimatedSavingsPaise = pricing.totalSavingsPaise;
    pool.pricingSnapshot = {
      totalOriginalPaise: pricing.totalOriginalPaise,
      totalDiscountPaise: pricing.totalDiscountPaise,
      taxPaise: pricing.taxPaise,
      shippingPaise: pricing.shippingPaise,
      platformFeePaise: pricing.platformFeePaise,
      poolPayablePaise: pricing.poolPayablePaise,
      confirmedAt: now,
    };
    await pool.save();

    for (let i = 0; i < pricing.breakdown.length; i += 1) {
      const row = pricing.breakdown[i];
      const participant = participants.find(
        (p) => String(p._id || p.userId) === String(row.participantKey)
      );
      if (participant) {
        participant.status = PARTICIPANT_STATUSES.PAYMENT_PENDING;
        participant.pricingSnapshot = {
          originalValuePaise: row.originalValuePaise,
          shareRatio: row.shareRatio,
          discountPaise: row.discountPaise,
          taxPaise: row.taxPaise,
          shippingPaise: row.shippingPaise,
          platformFeePaise: row.platformFeePaise,
          payablePaise: row.payablePaise,
          savingsPaise: row.savingsPaise,
          capturedAt: now,
        };
        await participant.save();
      }
    }

    await PoolEvent.create({
      poolId: pool._id,
      eventType: 'POOL_LOCKED',
      actorId: req.user._id,
      fromStatus: prevStatus,
      toStatus: POOL_STATUSES.AWAITING_PAYMENT,
      metadata: {
        poolPayablePaise: pricing.poolPayablePaise,
        paymentDeadlineAt,
      },
    });

    await recordAuditLog({
      req,
      actorId: req.user._id,
      actorRole: req.user.role,
      action: 'POOL_LOCKED',
      entityType: 'Pool',
      entityId: pool._id,
      beforeState: { status: prevStatus },
      afterState: { status: pool.status, poolPayablePaise: pricing.poolPayablePaise },
    });

    return { pool, pricing, participants };
  });

  emitToPool(String(result.pool._id), SOCKET_EVENTS.POOL_LOCKED, {
    poolId: String(result.pool._id),
    status: result.pool.status,
    paymentDeadlineAt: result.pool.paymentDeadlineAt,
  });

  const activeParticipants = (result.participants || []).filter(
    (p) => !['CANCELLED', 'REFUNDED', 'EXPIRED'].includes(p.status)
  );
  const participantByUser = new Map(activeParticipants.map((p) => [String(p.userId), p]));
  const deadlineLabel = result.pool.paymentDeadlineAt
    ? new Date(result.pool.paymentDeadlineAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })
    : '';
  await notifyUsers({
    userIds: activeParticipants.map((p) => p.userId),
    type: 'POOL_LOCKED',
    title: `Payment open: ${result.pool.title}`,
    message: `Your split is locked and ready for payment. Complete your contribution before the deadline to confirm the deal.`,
    ctaLabel: 'Pay My Share',
    ctaPath: buildPoolPath(result.pool),
    data: { poolId: String(result.pool._id), shareCode: result.pool.shareCode || '' },
    getPersonalization: (user) => {
      const p = participantByUser.get(String(user._id));
      const payablePaise = p?.pricingSnapshot?.payablePaise;
      return {
        message: Number.isSafeInteger(payablePaise)
          ? `Your split ${result.pool.title} is locked. Please pay your share of ${formatINR(payablePaise)}${
              deadlineLabel ? ` before ${deadlineLabel}` : ''
            } to confirm the deal.`
          : `Your split ${result.pool.title} is locked and ready for payment.`,
        details: [
          { label: 'Retailer', value: result.pool.retailer },
          ...(Number.isSafeInteger(payablePaise)
            ? [{ label: 'Amount Due', value: formatINR(payablePaise) }]
            : []),
          ...(deadlineLabel ? [{ label: 'Payment Deadline (IST)', value: deadlineLabel }] : []),
        ],
      };
    },
  });

  res.status(200).json({
    success: true,
    data: { pool: result.pool, pricing: result.pricing },
  });
});

export const getPoolCancellationEligibility = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    throw ApiError.badRequest('Invalid pool id', null, 'INVALID_ID');
  }

  const pool = await Pool.findById(id).lean();
  if (!pool) throw ApiError.notFound('Pool not found', 'POOL_NOT_FOUND');

  const participant = await PoolParticipant.findOne({
    poolId: pool._id,
    userId: req.user._id,
  }).lean();

  const payment = participant
    ? await Payment.findOne({
        poolId: pool._id,
        participantId: participant._id,
      }).lean()
    : null;

  let alreadyRefundedPaise = 0;
  if (payment) {
    const priorRefunds = await Refund.find({
      paymentId: payment._id,
      status: { $in: ACTIVE_REFUND_STATUSES },
    }).lean();
    alreadyRefundedPaise = (priorRefunds || []).reduce((sum, r) => sum + (r.amountPaise || 0), 0);
  }

  const eligibility = evaluatePoolCancellationEligibility({
    pool,
    participant,
    userRole: req.user.role,
    userId: req.user._id,
    payment,
    alreadyRefundedPaise,
  });

  res.status(200).json({ success: true, data: { eligibility } });
});

export const cancelPool = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    throw ApiError.badRequest('Invalid pool id', null, 'INVALID_ID');
  }

  const pool = await Pool.findById(id);
  if (!pool) {
    throw ApiError.notFound('Pool not found', 'POOL_NOT_FOUND');
  }

  const isAdmin = [USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN].includes(req.user.role);
  const participant = await PoolParticipant.findOne({ poolId: pool._id, userId: req.user._id });
  const payment = participant
    ? await Payment.findOne({ poolId: pool._id, participantId: participant._id })
    : null;

  let alreadyRefundedPaise = 0;
  if (payment) {
    const priorRefunds = await Refund.find({
      paymentId: payment._id,
      status: { $in: ACTIVE_REFUND_STATUSES },
    }).lean();
    alreadyRefundedPaise = (priorRefunds || []).reduce((sum, r) => sum + (r.amountPaise || 0), 0);
  }

  const eligibility = evaluatePoolCancellationEligibility({
    pool,
    participant,
    userRole: req.user.role,
    userId: req.user._id,
    payment,
    alreadyRefundedPaise,
  });

  if (!eligibility.allowed) {
    const status = eligibility.code === 'NOT_AUTHORIZED' ? 403 : 409;
    throw new ApiError(status, eligibility.message, { code: eligibility.code });
  }

  const reasonCode =
    req.body?.reasonCode && Object.values(CANCELLATION_REASONS).includes(req.body.reasonCode)
      ? req.body.reasonCode
      : CANCELLATION_REASONS.OTHER;
  const reason = String(req.body?.reason || 'Pool cancelled').trim().slice(0, 500) || 'Pool cancelled';

  // Paid awaiting-payment, confirmed, or in-fulfillment customer cancellations require manual review
  if (eligibility.requiresManualReview) {
    const existingPending = await CancellationRequest.findOne({
      targetType: CANCELLATION_TARGET_TYPES.POOL,
      targetId: pool._id,
      requestedBy: req.user._id,
      status: CANCELLATION_STATUSES.PENDING_REVIEW,
    });
    if (existingPending) {
      return res.status(200).json({
        success: true,
        idempotentReplay: true,
        data: { cancellationRequest: existingPending, pool },
      });
    }

    const cancellationRequest = await CancellationRequest.create({
      targetType: CANCELLATION_TARGET_TYPES.POOL,
      targetId: pool._id,
      poolId: pool._id,
      participantId: participant?._id || null,
      paymentId: payment?._id || null,
      requestedBy: req.user._id,
      requestedByRole: req.user.role,
      reasonCode,
      reason,
      status: CANCELLATION_STATUSES.PENDING_REVIEW,
      requiresManualReview: true,
      retailerCancellationRequired: eligibility.retailerVerificationRequired,
      pricingSnapshot: {
        paidPaise: eligibility.refundPreview?.paidPaise || 0,
        discountPaise: eligibility.refundPreview?.discountPaise || 0,
        taxPaise: eligibility.refundPreview?.taxPaise || 0,
        shippingPaise: eligibility.refundPreview?.shippingPaise || 0,
        platformFeePaise: eligibility.refundPreview?.platformFeePaise || 0,
        nonRefundableFeePaise: eligibility.refundPreview?.nonRefundableFeePaise || 0,
        refundablePaise: eligibility.refundPreview?.refundablePaise || 0,
      },
    });

    await recordAuditLog({
      req,
      actorId: req.user._id,
      actorRole: req.user.role,
      action: 'POOL_CANCELLATION_REQUESTED',
      entityType: 'Pool',
      entityId: pool._id,
      metadata: { reasonCode, reason, cancellationRequestId: String(cancellationRequest._id) },
    });

    await notifyUsers({
      userIds: [req.user._id],
      type: 'CANCELLATION_REQUESTED',
      title: `Cancellation requested: ${pool.title}`,
      message: eligibility.message,
      ctaLabel: 'View My Splits',
      ctaPath: '/my-splits',
      data: { poolId: String(pool._id), cancellationRequestId: String(cancellationRequest._id) },
    });

    return res.status(202).json({
      success: true,
      data: { cancellationRequest, pool, requiresManualReview: true },
    });
  }

  assertValidTransition(pool.status, POOL_STATUSES.CANCELLED);

  const prevStatus = pool.status;
  pool.status = POOL_STATUSES.CANCELLED;
  await pool.save();

  await InventoryReservation.updateMany(
    { poolId: pool._id, status: 'RESERVED' },
    { $set: { status: 'RELEASED' } }
  );

  // Cancel any uncaptured pending payment attempts safely
  if (typeof Payment.updateMany === 'function') {
    await Payment.updateMany(
      { poolId: pool._id, status: { $in: [PAYMENT_STATUSES.CREATED, PAYMENT_STATUSES.AUTHORIZED] } },
      { $set: { status: PAYMENT_STATUSES.FAILED, failureReason: 'POOL_CANCELLED' } }
    ).catch(() => {});
  }

  await PoolEvent.create({
    poolId: pool._id,
    eventType: 'POOL_CANCELLED',
    actorId: req.user._id,
    fromStatus: prevStatus,
    toStatus: POOL_STATUSES.CANCELLED,
    metadata: { reasonCode, reason },
  });

  await recordAuditLog({
    req,
    actorId: req.user._id,
    actorRole: req.user.role,
    action: isAdmin ? 'ADMIN_POOL_CANCELLED' : 'POOL_CANCELLED',
    entityType: 'Pool',
    entityId: pool._id,
    beforeState: { status: prevStatus },
    afterState: { status: POOL_STATUSES.CANCELLED },
    metadata: { reasonCode, reason },
  });

  emitToPool(String(pool._id), SOCKET_EVENTS.POOL_CANCELLED, {
    poolId: String(pool._id),
    status: POOL_STATUSES.CANCELLED,
  });

  const cancelledParticipants = await PoolParticipant.find({ poolId: pool._id });
  await notifyUsers({
    userIds: (cancelledParticipants || []).map((p) => p.userId),
    excludeUserIds: [req.user._id],
    type: 'POOL_CANCELLED',
    title: `Split cancelled: ${pool.title}`,
    message: `The split "${pool.title}" at ${pool.retailer} was cancelled.`,
    ctaLabel: 'Browse Live Feed',
    ctaPath: '/feed',
    details: [
      { label: 'Retailer', value: pool.retailer },
      { label: 'Status', value: 'CANCELLED' },
    ],
    data: { poolId: String(pool._id), shareCode: pool.shareCode || '' },
  });

  res.status(200).json({
    success: true,
    data: { pool },
  });
});

async function detachParticipantAndReopen({ pool, participant, actorId, eventType, session }) {
  await withSession(PoolParticipant.deleteOne({ _id: participant._id }), session);
  await withSession(
    InventoryReservation.updateMany(
      { poolId: pool._id, participantId: participant._id, status: 'RESERVED' },
      { $set: { status: 'RELEASED' } }
    ),
    session
  );

  const remaining = await withSession(PoolParticipant.find({ poolId: pool._id }), session);
  const remainingList = Array.isArray(remaining) ? remaining : [];
  const prevStatus = pool.status;

  // Transfer ownership cleanly if the departing user was the pool creator.
  let newCreatorId = pool.creatorId;
  if (
    remainingList.length > 0 &&
    String(pool.creatorId) === String(participant.userId)
  ) {
    const nextHost = remainingList[0];
    newCreatorId = nextHost.userId;
    pool.creatorId = nextHost.userId;
    nextHost.isCreator = true;
    if (typeof nextHost.save === 'function') {
      await nextHost.save();
    }
  }

  pool.currentParticipants = Math.max(1, remainingList.length || 1);
  if (pool.status === POOL_STATUSES.FULL && pool.currentParticipants < pool.maxParticipants) {
    pool.status = POOL_STATUSES.OPEN;
  }

  if (remainingList.length <= 1) {
    const solo = remainingList[0];
    pool.estimatedOriginalTotalPaise = solo
      ? (solo.originalValuePaise || 0) * (solo.quantity || 1)
      : 0;
    pool.estimatedSavingsPaise = 0;
    if (typeof PoolMessage.deleteMany === 'function') {
      await withSession(PoolMessage.deleteMany({ poolId: pool._id }), session);
    }
  } else {
    const offer = await withSession(Offer.findById(pool.offerId), session);
    const pricing = offer ? computePoolPricing({ offer, participants: remainingList }) : null;
    if (pricing) {
      pool.estimatedOriginalTotalPaise = pricing.totalOriginalPaise;
      pool.estimatedSavingsPaise = pricing.totalSavingsPaise;
    }
  }

  pool.version = (pool.version || 0) + 1;
  await pool.save();

  await PoolEvent.create({
    poolId: pool._id,
    eventType,
    actorId,
    fromStatus: prevStatus,
    toStatus: pool.status,
    metadata: {
      removedParticipantId: String(participant._id),
      removedUserId: String(participant.userId),
      currentParticipants: pool.currentParticipants,
      newCreatorId: String(newCreatorId),
    },
  });

  return { pool, remainingList, remainingCount: remainingList.length, newCreatorId };
}

/**
 * Option 1: Leave this match — removes the current user's connection with the selected
 * participant while keeping the remaining pool active and unaffected.
 */
export const leaveMatch = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    throw ApiError.badRequest('Invalid pool id', null, 'INVALID_ID');
  }
  const requestedParticipantId = req.body?.participantId ? String(req.body.participantId) : '';
  if (requestedParticipantId && !mongoose.isValidObjectId(requestedParticipantId)) {
    throw ApiError.badRequest('Invalid participant id', null, 'INVALID_ID');
  }

  const outcome = await runInTransaction(async (session) => {
    const pool = await withSession(Pool.findById(id), session);
    if (!pool) {
      throw ApiError.notFound('Pool not found', 'POOL_NOT_FOUND');
    }
    if (![POOL_STATUSES.OPEN, POOL_STATUSES.FULL].includes(pool.status)) {
      throw ApiError.conflict(
        `Cannot leave a match while pool is ${pool.status}`,
        'POOL_NOT_MODIFIABLE'
      );
    }

    const participants = await withSession(PoolParticipant.find({ poolId: pool._id }), session);
    const activeList = (Array.isArray(participants) ? participants : []).filter(
      (p) => p.status !== PARTICIPANT_STATUSES.CANCELLED
    );

    const mine = activeList.find((p) => String(p.userId) === String(req.user._id));
    if (!mine) {
      throw ApiError.forbidden('You are not an active participant in this pool');
    }

    const others = activeList.filter((p) => String(p.userId) !== String(req.user._id));
    if (others.length === 0) {
      throw ApiError.conflict(
        'No other participants have joined this pool yet',
        'NO_OTHER_PARTICIPANTS'
      );
    }

    const target = requestedParticipantId
      ? others.find((p) => String(p._id) === requestedParticipantId)
      : others[0];
    if (!target) {
      throw ApiError.notFound('Selected participant not found in this pool', 'PARTICIPANT_NOT_FOUND');
    }

    // Symmetrically disconnect the match while keeping both participants and the pool active.
    const myExcluded = new Set((mine.excludedUserIds || []).map(String));
    myExcluded.add(String(target.userId));
    mine.excludedUserIds = [...myExcluded];
    await mine.save();

    const targetExcluded = new Set((target.excludedUserIds || []).map(String));
    targetExcluded.add(String(mine.userId));
    target.excludedUserIds = [...targetExcluded];
    await target.save();

    if (activeList.length === 2 && typeof PoolMessage.deleteMany === 'function') {
      await withSession(PoolMessage.deleteMany({ poolId: pool._id }), session);
    }

    await PoolEvent.create({
      poolId: pool._id,
      eventType: 'MATCH_LEFT',
      actorId: req.user._id,
      fromStatus: pool.status,
      toStatus: pool.status,
      metadata: {
        actorUserId: String(req.user._id),
        unmatchedParticipantId: String(target._id),
        unmatchedUserId: String(target.userId),
      },
    });

    return { pool, mine, target };
  });

  emitToPool(String(outcome.pool._id), SOCKET_EVENTS.CAPACITY_UPDATED, {
    poolId: String(outcome.pool._id),
    currentParticipants: outcome.pool.currentParticipants,
    maxParticipants: outcome.pool.maxParticipants,
    status: outcome.pool.status,
    matchLeft: true,
  });

  await notifyUsers({
    userIds: [outcome.target.userId],
    excludeUserIds: [req.user._id],
    type: 'MATCH_LEFT',
    title: `Match updated: ${outcome.pool.title}`,
    message: `${req.user.name || 'A participant'} left their match with you in "${outcome.pool.title}". The pool remains active.`,
    ctaLabel: 'View Pool',
    ctaPath: buildPoolPath(outcome.pool),
    data: { poolId: String(outcome.pool._id), shareCode: outcome.pool.shareCode || '' },
  });

  res.status(200).json({
    success: true,
    data: {
      pool: outcome.pool,
      participant: outcome.mine,
      unmatchedParticipantId: String(outcome.target._id),
    },
  });
});

/**
 * Option 2: Exit pool completely — removes only the current user from the pool.
 * Remaining participants keep using the pool (creator ownership transfers if host exits).
 */
export const leavePool = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    throw ApiError.badRequest('Invalid pool id', null, 'INVALID_ID');
  }

  const outcome = await runInTransaction(async (session) => {
    const pool = await withSession(Pool.findById(id), session);
    if (!pool) {
      throw ApiError.notFound('Pool not found', 'POOL_NOT_FOUND');
    }
    if (![POOL_STATUSES.OPEN, POOL_STATUSES.FULL].includes(pool.status)) {
      throw ApiError.conflict(
        `Cannot leave a pool while status is ${pool.status}`,
        'POOL_NOT_MODIFIABLE'
      );
    }

    const participants = await withSession(PoolParticipant.find({ poolId: pool._id }), session);
    const activeList = (Array.isArray(participants) ? participants : []).filter(
      (p) => p.status !== PARTICIPANT_STATUSES.CANCELLED
    );

    const participant = activeList.find((p) => String(p.userId) === String(req.user._id));
    if (!participant) {
      throw ApiError.notFound('You are not a participant in this pool', 'NOT_IN_POOL');
    }

    if (activeList.length <= 1) {
      throw ApiError.conflict(
        'No other participants remain in this pool. Confirm Delete Pool to remove it.',
        'USE_DELETE_POOL'
      );
    }

    return detachParticipantAndReopen({
      pool,
      participant,
      actorId: req.user._id,
      eventType: 'PARTICIPANT_LEFT',
      session,
    });
  });

  emitToPool(String(outcome.pool._id), SOCKET_EVENTS.CAPACITY_UPDATED, {
    poolId: String(outcome.pool._id),
    currentParticipants: outcome.pool.currentParticipants,
    maxParticipants: outcome.pool.maxParticipants,
    status: outcome.pool.status,
  });

  await notifyUsers({
    userIds: outcome.remainingList.map((p) => p.userId),
    excludeUserIds: [req.user._id],
    type: 'PARTICIPANT_LEFT',
    title: `Participant exited: ${outcome.pool.title}`,
    message: `${req.user.name || 'A participant'} exited the pool. Remaining participants can continue (${outcome.pool.currentParticipants}/${outcome.pool.maxParticipants}).`,
    ctaLabel: 'View Pool',
    ctaPath: buildPoolPath(outcome.pool),
    data: { poolId: String(outcome.pool._id), shareCode: outcome.pool.shareCode || '' },
  });

  res.status(200).json({
    success: true,
    data: {
      pool: outcome.pool,
      newCreatorId: String(outcome.newCreatorId),
    },
  });
});

/**
 * Deletes a pool ONLY when no other participants have joined (after explicit confirmation).
 */
export const deleteOwnPool = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    throw ApiError.badRequest('Invalid pool id', null, 'INVALID_ID');
  }

  const pool = await Pool.findById(id);
  if (!pool) {
    throw ApiError.notFound('Pool not found', 'POOL_NOT_FOUND');
  }
  if (String(pool.creatorId) !== String(req.user._id)) {
    throw ApiError.forbidden('Only the pool creator can delete this pool');
  }
  if (![POOL_STATUSES.OPEN, POOL_STATUSES.FULL].includes(pool.status)) {
    throw ApiError.conflict(
      `Cannot delete pool while status is ${pool.status}`,
      'POOL_NOT_MODIFIABLE'
    );
  }

  const existingParticipants = await PoolParticipant.find({ poolId: pool._id }).select('userId status').lean();
  const activeOthers = (Array.isArray(existingParticipants) ? existingParticipants : []).filter(
    (p) =>
      p.status !== PARTICIPANT_STATUSES.CANCELLED &&
      String(p.userId) !== String(req.user._id)
  );
  if (activeOthers.length > 0) {
    throw ApiError.conflict(
      'Other participants are still in this pool. Use Exit pool completely instead.',
      'POOL_HAS_PARTICIPANTS'
    );
  }

  const deleted = await runInTransaction((session) =>
    removePoolCascade({
      pool,
      req,
      actorId: req.user._id,
      actorRole: req.user.role,
      action: 'POOL_DELETED_BY_HOST',
      session,
    })
  );

  res.status(200).json({
    success: true,
    data: { deleted },
  });
});
