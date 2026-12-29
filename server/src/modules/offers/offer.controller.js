import mongoose from 'mongoose';
import { OFFER_VERIFICATION_STATUSES, USER_ROLES } from '@cobuy/shared';
import { Category, Offer } from '../../models/index.js';
import { ApiError } from '../../utils/ApiError.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { recordAuditLog } from '../../services/audit.service.js';
import {
  createOfferSchema,
  updateOfferSchema,
  verifyOfferSchema,
} from './offer.validators.js';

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

function isAdminUser(user) {
  return Boolean(user && [USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN].includes(user.role));
}

export const listOffers = asyncHandler(async (req, res) => {
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 12));
  const skip = (page - 1) * limit;

  const admin = isAdminUser(req.user);
  const filter = {};

  if (!admin) {
    filter.isActive = true;
    filter.verificationStatus = OFFER_VERIFICATION_STATUSES.VERIFIED;
    filter.validUntil = { $gt: new Date() };
  } else {
    if (req.query.includeInactive !== 'true') {
      filter.isActive = true;
    }
    if (
      req.query.verificationStatus &&
      req.query.verificationStatus !== 'all' &&
      Object.values(OFFER_VERIFICATION_STATUSES).includes(req.query.verificationStatus)
    ) {
      filter.verificationStatus = req.query.verificationStatus;
    }
  }

  if (req.query.category && req.query.category !== 'all') {
    filter.categorySlug = String(req.query.category).trim().toLowerCase();
  }
  if (req.query.offerType && req.query.offerType !== 'all') {
    filter.offerType = String(req.query.offerType).trim();
  }
  if (req.query.city && req.query.city !== 'All Locations') {
    filter.city = new RegExp(`^${escapeRegex(String(req.query.city).trim())}$`, 'i');
  }
  if (req.query.q && String(req.query.q).trim()) {
    const rx = new RegExp(escapeRegex(String(req.query.q).trim()), 'i');
    filter.$or = [{ title: rx }, { retailer: rx }, { brand: rx }, { mallOrVenue: rx }];
  }

  const [offers, total] = await Promise.all([
    Offer.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Offer.countDocuments(filter),
  ]);

  res.status(200).json({
    success: true,
    data: {
      offers,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    },
  });
});

export const getOfferById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    throw ApiError.badRequest('Invalid offer id', null, 'INVALID_ID');
  }

  const offer = await Offer.findById(id).lean();
  if (!offer || !offer.isActive) {
    throw ApiError.notFound('Offer not found', 'OFFER_NOT_FOUND');
  }

  const canViewUnverified =
    isAdminUser(req.user) ||
    (req.user && offer.createdBy && String(offer.createdBy) === String(req.user._id));

  if (offer.verificationStatus !== OFFER_VERIFICATION_STATUSES.VERIFIED && !canViewUnverified) {
    throw ApiError.notFound('Offer not found', 'OFFER_NOT_FOUND');
  }

  res.status(200).json({
    success: true,
    data: { offer },
  });
});

export const createOffer = asyncHandler(async (req, res) => {
  const data = parseOrThrow(createOfferSchema, req.body);

  const category = await Category.findOne({ slug: data.categorySlug, isActive: true });
  if (!category) {
    throw ApiError.badRequest(
      `Unknown or inactive category: ${data.categorySlug}`,
      null,
      'INVALID_CATEGORY'
    );
  }

  // Never trust client-supplied verificationStatus; always enter PENDING_REVIEW.
  const offer = await Offer.create({
    ...data,
    verificationStatus: OFFER_VERIFICATION_STATUSES.PENDING_REVIEW,
    verifiedBy: null,
    verifiedAt: null,
    createdBy: req.user._id,
  });

  await recordAuditLog({
    req,
    actorId: req.user._id,
    actorRole: req.user.role,
    action: 'OFFER_CREATED',
    entityType: 'Offer',
    entityId: offer._id,
    afterState: {
      title: offer.title,
      offerType: offer.offerType,
      categorySlug: offer.categorySlug,
      verificationStatus: offer.verificationStatus,
    },
  });

  res.status(201).json({
    success: true,
    data: { offer },
  });
});

export const updateOffer = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    throw ApiError.badRequest('Invalid offer id', null, 'INVALID_ID');
  }

  const data = parseOrThrow(updateOfferSchema, req.body);
  const offer = await Offer.findById(id);
  if (!offer) {
    throw ApiError.notFound('Offer not found', 'OFFER_NOT_FOUND');
  }

  const admin = isAdminUser(req.user);
  const isOwner = offer.createdBy && String(offer.createdBy) === String(req.user._id);
  if (!admin && !(isOwner && offer.verificationStatus === OFFER_VERIFICATION_STATUSES.PENDING_REVIEW)) {
    throw ApiError.forbidden('You cannot edit this offer');
  }

  const before = {
    title: offer.title,
    verificationStatus: offer.verificationStatus,
    isActive: offer.isActive,
  };
  Object.assign(offer, data);
  // Edits by non-admins always keep PENDING_REVIEW
  if (!admin) {
    offer.verificationStatus = OFFER_VERIFICATION_STATUSES.PENDING_REVIEW;
  }
  await offer.save();

  await recordAuditLog({
    req,
    actorId: req.user._id,
    actorRole: req.user.role,
    action: 'OFFER_UPDATED',
    entityType: 'Offer',
    entityId: offer._id,
    beforeState: before,
    afterState: { title: offer.title, verificationStatus: offer.verificationStatus, isActive: offer.isActive },
  });

  res.status(200).json({
    success: true,
    data: { offer },
  });
});

export const verifyOffer = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    throw ApiError.badRequest('Invalid offer id', null, 'INVALID_ID');
  }

  const data = parseOrThrow(verifyOfferSchema, req.body);
  const offer = await Offer.findById(id);
  if (!offer) {
    throw ApiError.notFound('Offer not found', 'OFFER_NOT_FOUND');
  }

  const beforeStatus = offer.verificationStatus;
  offer.verificationStatus = data.status;
  offer.verifiedBy = req.user._id;
  offer.verifiedAt = new Date();
  await offer.save();

  await recordAuditLog({
    req,
    actorId: req.user._id,
    actorRole: req.user.role,
    action:
      data.status === OFFER_VERIFICATION_STATUSES.VERIFIED ? 'OFFER_VERIFIED' : 'OFFER_REJECTED',
    entityType: 'Offer',
    entityId: offer._id,
    beforeState: { verificationStatus: beforeStatus },
    afterState: { verificationStatus: offer.verificationStatus },
    metadata: { note: data.note || '' },
  });

  res.status(200).json({
    success: true,
    data: { offer },
  });
});

export const deactivateOffer = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    throw ApiError.badRequest('Invalid offer id', null, 'INVALID_ID');
  }

  const offer = await Offer.findById(id);
  if (!offer) {
    throw ApiError.notFound('Offer not found', 'OFFER_NOT_FOUND');
  }

  offer.isActive = false;
  await offer.save();

  await recordAuditLog({
    req,
    actorId: req.user._id,
    actorRole: req.user.role,
    action: 'OFFER_DEACTIVATED',
    entityType: 'Offer',
    entityId: offer._id,
  });

  res.status(200).json({
    success: true,
    data: { offer },
  });
});
