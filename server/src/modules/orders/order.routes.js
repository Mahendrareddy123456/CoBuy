import { Router } from 'express';
import { USER_ROLES } from '@cobuy/shared';
import { requireAuth, requireRoles } from '../../middleware/auth.js';
import {
  cancelOrderItem,
  createOrderFromPool,
  getOrderDetail,
  listAdminOrders,
  listMyOrders,
  recordRetailerConfirmation,
  updateShippingFulfillment,
  updateTicketFulfillment,
} from './order.controller.js';

const router = Router();

// Authenticated customer order & ticket tracking
router.get('/my', requireAuth, listMyOrders);
router.patch('/items/:itemId/cancel', requireAuth, cancelOrderItem);

// Admin & Super Admin centralized fulfillment operations
router.get(
  '/',
  requireAuth,
  requireRoles(USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN),
  listAdminOrders
);
router.post(
  '/from-pool/:poolId',
  requireAuth,
  requireRoles(USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN),
  createOrderFromPool
);
router.patch(
  '/:id/retailer-confirmation',
  requireAuth,
  requireRoles(USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN),
  recordRetailerConfirmation
);
router.patch(
  '/fulfillments/:fulfillmentId/shipping',
  requireAuth,
  requireRoles(USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN),
  updateShippingFulfillment
);
router.patch(
  '/fulfillments/:fulfillmentId/ticket',
  requireAuth,
  requireRoles(USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN),
  updateTicketFulfillment
);

// Detail route (owner or admin)
router.get('/:id', requireAuth, getOrderDetail);

export default router;
