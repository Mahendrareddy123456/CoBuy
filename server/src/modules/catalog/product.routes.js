import { Router } from 'express';
import { USER_ROLES } from '@cobuy/shared';
import { requireAuth, requireRoles } from '../../middleware/auth.js';
import {
  createProduct,
  deactivateProduct,
  getProductByIdOrSlug,
  listProducts,
  signMediaUpload,
  updateProduct,
} from './product.controller.js';

const router = Router();

router.get('/', listProducts);
router.post('/media/sign', requireAuth, signMediaUpload);
router.get('/:idOrSlug', getProductByIdOrSlug);

// Admin & Super Admin catalog management
router.post(
  '/',
  requireAuth,
  requireRoles(USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN),
  createProduct
);
router.patch(
  '/:id',
  requireAuth,
  requireRoles(USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN),
  updateProduct
);
router.delete(
  '/:id',
  requireAuth,
  requireRoles(USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN),
  deactivateProduct
);

export default router;
