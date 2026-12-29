import mongoose from 'mongoose';
import { Category } from '../../models/index.js';
import { ApiError } from '../../utils/ApiError.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { recordAuditLog } from '../../services/audit.service.js';
import { createCategorySchema, updateCategorySchema } from './product.validators.js';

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

export const listCategories = asyncHandler(async (req, res) => {
  const includeInactive =
    req.query.includeInactive === 'true' &&
    ['ADMIN', 'SUPER_ADMIN'].includes(req.user?.role);
  const filter = includeInactive ? {} : { isActive: true };
  const categories = await Category.find(filter).sort({ displayOrder: 1, name: 1 }).lean();

  res.status(200).json({
    success: true,
    data: { categories },
  });
});

export const getCategoryBySlug = asyncHandler(async (req, res) => {
  const slug = String(req.params.slug || '').trim().toLowerCase();
  const category = await Category.findOne({ slug, isActive: true }).lean();
  if (!category) {
    throw ApiError.notFound(`Category not found: ${slug}`, 'CATEGORY_NOT_FOUND');
  }
  res.status(200).json({
    success: true,
    data: { category },
  });
});

export const createCategory = asyncHandler(async (req, res) => {
  const data = parseOrThrow(createCategorySchema, req.body);
  const existing = await Category.findOne({ slug: data.slug });
  if (existing) {
    throw ApiError.conflict(`Category slug already exists: ${data.slug}`, 'SLUG_EXISTS');
  }

  const category = await Category.create(data);

  await recordAuditLog({
    req,
    actorId: req.user._id,
    actorRole: req.user.role,
    action: 'CATEGORY_CREATED',
    entityType: 'Category',
    entityId: category._id,
    afterState: { slug: category.slug, name: category.name, fulfillmentMode: category.fulfillmentMode },
  });

  res.status(201).json({
    success: true,
    data: { category },
  });
});

export const updateCategory = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    throw ApiError.badRequest('Invalid category id', null, 'INVALID_ID');
  }
  const data = parseOrThrow(updateCategorySchema, req.body);
  const category = await Category.findById(id);
  if (!category) {
    throw ApiError.notFound('Category not found', 'CATEGORY_NOT_FOUND');
  }

  const before = { name: category.name, isActive: category.isActive };
  Object.assign(category, data);
  await category.save();

  await recordAuditLog({
    req,
    actorId: req.user._id,
    actorRole: req.user.role,
    action: 'CATEGORY_UPDATED',
    entityType: 'Category',
    entityId: category._id,
    beforeState: before,
    afterState: { name: category.name, isActive: category.isActive },
  });

  res.status(200).json({
    success: true,
    data: { category },
  });
});

export const deactivateCategory = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    throw ApiError.badRequest('Invalid category id', null, 'INVALID_ID');
  }
  const category = await Category.findById(id);
  if (!category) {
    throw ApiError.notFound('Category not found', 'CATEGORY_NOT_FOUND');
  }

  category.isActive = false;
  await category.save();

  await recordAuditLog({
    req,
    actorId: req.user._id,
    actorRole: req.user.role,
    action: 'CATEGORY_DEACTIVATED',
    entityType: 'Category',
    entityId: category._id,
  });

  res.status(200).json({
    success: true,
    data: { category },
  });
});
