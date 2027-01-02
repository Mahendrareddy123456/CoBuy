import { Router } from 'express';
import { USER_ROLES } from '@cobuy/shared';
import { requireAuth, requireRoles } from '../../middleware/auth.js';
import {
  createComplaint,
  deleteAdminPool,
  getAdminOverview,
  listAdminCancellations,
  listAdminPools,
  listAdminRefunds,
  listComplaints,
  listUsers,
  resolveComplaint,
  reviewCancellationRequest,
  setOfferHolderVerification,
  updateUserRole,
} from './admin.controller.js';

const router = Router();

// Customer support complaint submission
router.post('/complaints', requireAuth, createComplaint);

// Admin & Super Admin endpoints
router.get(
  '/overview',
  requireAuth,
  requireRoles(USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN),
  getAdminOverview
);
router.get(
  '/pools',
  requireAuth,
  requireRoles(USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN),
  listAdminPools
);
router.delete(
  '/pools/:id',
  requireAuth,
  requireRoles(USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN),
  deleteAdminPool
);
router.get(
  '/users',
  requireAuth,
  requireRoles(USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN),
  listUsers
);
router.patch(
  '/users/:id/verify-holder',
  requireAuth,
  requireRoles(USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN),
  setOfferHolderVerification
);
router.get(
  '/complaints',
  requireAuth,
  requireRoles(USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN),
  listComplaints
);
router.patch(
  '/complaints/:id',
  requireAuth,
  requireRoles(USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN),
  resolveComplaint
);
router.get(
  '/refunds',
  requireAuth,
  requireRoles(USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN),
  listAdminRefunds
);
router.get(
  '/cancellations',
  requireAuth,
  requireRoles(USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN),
  listAdminCancellations
);
router.patch(
  '/cancellations/:id/review',
  requireAuth,
  requireRoles(USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN),
  reviewCancellationRequest
);

// Super Admin ONLY: role & permission assignment
router.patch(
  '/users/:id/role',
  requireAuth,
  requireRoles(USER_ROLES.SUPER_ADMIN),
  updateUserRole
);

export default router;
