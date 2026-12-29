import { Router } from 'express';
import { USER_ROLES } from '@cobuy/shared';
import { optionalAuth, requireAuth, requireRoles } from '../../middleware/auth.js';
import {
  createOffer,
  deactivateOffer,
  getOfferById,
  listOffers,
  updateOffer,
  verifyOffer,
} from './offer.controller.js';

const router = Router();

// Public verified offer feed (admins see full statuses when authenticated)
router.get('/', optionalAuth, listOffers);
// Admin view of all offers (including PENDING_REVIEW / REJECTED)
router.get(
  '/admin/all',
  requireAuth,
  requireRoles(USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN),
  listOffers
);
router.get('/:id', optionalAuth, getOfferById);

// Authenticated customers & admins can submit offers (always starts as PENDING_REVIEW)
router.post('/', requireAuth, createOffer);
router.patch('/:id', requireAuth, updateOffer);

// Admin & Super Admin verification workflow
router.patch(
  '/:id/verify',
  requireAuth,
  requireRoles(USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN),
  verifyOffer
);
router.delete(
  '/:id',
  requireAuth,
  requireRoles(USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN),
  deactivateOffer
);

export default router;
