import { Router } from 'express';
import { USER_ROLES } from '@cobuy/shared';
import { optionalAuth, requireAuth, requireRoles } from '../../middleware/auth.js';
import {
  createCategory,
  deactivateCategory,
  getCategoryBySlug,
  listCategories,
  updateCategory,
} from './category.controller.js';

const router = Router();

router.get('/', optionalAuth, listCategories);
router.get('/:slug', getCategoryBySlug);

// Admin & Super Admin catalog management
router.post(
  '/',
  requireAuth,
  requireRoles(USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN),
  createCategory
);
router.patch(
  '/:id',
  requireAuth,
  requireRoles(USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN),
  updateCategory
);
router.delete(
  '/:id',
  requireAuth,
  requireRoles(USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN),
  deactivateCategory
);

export default router;
