import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { Category, Product } from '../../models/index.js';
import { ApiError } from '../../utils/ApiError.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { recordAuditLog } from '../../services/audit.service.js';
import { createSignedUploadParams } from '../../services/cloudinary.service.js';
import {
  createProductSchema,
  toSlug,
  updateProductSchema,
} from './product.validators.js';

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

export const listProducts = asyncHandler(async (req, res) => {
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 12));
  const skip = (page - 1) * limit;

  const filter = { isActive: true };

  if (req.query.category && req.query.category !== 'all') {
    filter.categorySlug = String(req.query.category).trim().toLowerCase();
  }
  if (req.query.city && req.query.city !== 'All Locations') {
    filter.city = new RegExp(`^${escapeRegex(req.query.city.trim())}$`, 'i');
  }
  if (req.query.brand) {
    filter.brand = new RegExp(escapeRegex(String(req.query.brand).trim()), 'i');
  }
  if (req.query.inStock === 'true') {
    filter.stockQuantity = { $gt: 0 };
  }
  if (req.query.minPricePaise !== undefined || req.query.maxPricePaise !== undefined) {
    filter.pricePaise = {};
    const min = Number(req.query.minPricePaise);
    const max = Number(req.query.maxPricePaise);
    if (Number.isSafeInteger(min) && min >= 0) filter.pricePaise.$gte = min;
    if (Number.isSafeInteger(max) && max >= 0) filter.pricePaise.$lte = max;
    if (Object.keys(filter.pricePaise).length === 0) delete filter.pricePaise;
  }
  if (req.query.q && String(req.query.q).trim()) {
    const rx = new RegExp(escapeRegex(String(req.query.q).trim()), 'i');
    filter.$or = [{ title: rx }, { brand: rx }, { retailer: rx }, { mallOrVenue: rx }];
  }

  const sortMap = {
    newest: { createdAt: -1 },
    price_asc: { pricePaise: 1 },
    price_desc: { pricePaise: -1 },
  };
  const sort = sortMap[req.query.sort] || sortMap.newest;

  const [products, total] = await Promise.all([
    Product.find(filter).sort(sort).skip(skip).limit(limit).lean(),
    Product.countDocuments(filter),
  ]);

  res.status(200).json({
    success: true,
    data: {
      products,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    },
  });
});

export const getProductByIdOrSlug = asyncHandler(async (req, res) => {
  const key = String(req.params.idOrSlug || '').trim();
  const query = mongoose.isValidObjectId(key)
    ? { _id: key, isActive: true }
    : { slug: key.toLowerCase(), isActive: true };

  const product = await Product.findOne(query).lean();
  if (!product) {
    throw ApiError.notFound('Product not found', 'PRODUCT_NOT_FOUND');
  }

  res.status(200).json({
    success: true,
    data: { product },
  });
});

export const createProduct = asyncHandler(async (req, res) => {
  const data = parseOrThrow(createProductSchema, req.body);

  const category = await Category.findOne({ slug: data.categorySlug, isActive: true });
  if (!category) {
    throw ApiError.badRequest(
      `Unknown or inactive category: ${data.categorySlug}`,
      null,
      'INVALID_CATEGORY'
    );
  }

  const uniqueSuffix = crypto.randomBytes(3).toString('hex');
  const slug = `${toSlug(data.title)}-${uniqueSuffix}`;

  const product = await Product.create({
    ...data,
    slug,
    categoryId: category._id,
    createdBy: req.user._id,
  });

  await recordAuditLog({
    req,
    actorId: req.user._id,
    actorRole: req.user.role,
    action: 'PRODUCT_CREATED',
    entityType: 'Product',
    entityId: product._id,
    afterState: {
      title: product.title,
      categorySlug: product.categorySlug,
      pricePaise: product.pricePaise,
    },
  });

  res.status(201).json({
    success: true,
    data: { product },
  });
});

export const updateProduct = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    throw ApiError.badRequest('Invalid product id', null, 'INVALID_ID');
  }

  const data = parseOrThrow(updateProductSchema, req.body);
  const product = await Product.findById(id);
  if (!product) {
    throw ApiError.notFound('Product not found', 'PRODUCT_NOT_FOUND');
  }

  const before = {
    title: product.title,
    pricePaise: product.pricePaise,
    stockQuantity: product.stockQuantity,
    isActive: product.isActive,
  };

  Object.assign(product, data);
  await product.save();

  await recordAuditLog({
    req,
    actorId: req.user._id,
    actorRole: req.user.role,
    action: 'PRODUCT_UPDATED',
    entityType: 'Product',
    entityId: product._id,
    beforeState: before,
    afterState: {
      title: product.title,
      pricePaise: product.pricePaise,
      stockQuantity: product.stockQuantity,
      isActive: product.isActive,
    },
  });

  res.status(200).json({
    success: true,
    data: { product },
  });
});

export const deactivateProduct = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    throw ApiError.badRequest('Invalid product id', null, 'INVALID_ID');
  }

  const product = await Product.findById(id);
  if (!product) {
    throw ApiError.notFound('Product not found', 'PRODUCT_NOT_FOUND');
  }

  product.isActive = false;
  await product.save();

  await recordAuditLog({
    req,
    actorId: req.user._id,
    actorRole: req.user.role,
    action: 'PRODUCT_DEACTIVATED',
    entityType: 'Product',
    entityId: product._id,
  });

  res.status(200).json({
    success: true,
    data: { product },
  });
});

export const signMediaUpload = asyncHandler(async (req, res) => {
  const folder = typeof req.body?.folder === 'string' ? req.body.folder : 'cobuy/products';
  const signed = createSignedUploadParams({ folder });
  if (!signed.configured) {
    return res.status(503).json({
      success: false,
      error: {
        code: 'CLOUDINARY_NOT_CONFIGURED',
        message: 'Configure CLOUDINARY_* variables in server/.env to enable media uploads.',
      },
    });
  }
  return res.status(200).json({
    success: true,
    data: signed,
  });
});
