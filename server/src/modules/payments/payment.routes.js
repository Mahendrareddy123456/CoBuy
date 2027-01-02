import { Router } from 'express';
import { USER_ROLES } from '@cobuy/shared';
import { requireAuth, requireRoles } from '../../middleware/auth.js';
import {
  createPaymentOrder,
  handleWebhook,
  listMyPayments,
  processRefund,
  reconcilePayments,
  requestRefund,
  retryRefund,
  verifyPayment,
} from './payment.controller.js';

const router = Router();

// Razorpay server-to-server webhook (HMAC verified against req.rawBody)
router.post('/webhook', handleWebhook);

// Authenticated customer payment endpoints
router.get('/my', requireAuth, listMyPayments);
router.post('/orders', requireAuth, createPaymentOrder);
router.post('/verify', requireAuth, verifyPayment);
router.post('/:id/refunds', requireAuth, requestRefund);

// Admin & Super Admin refund / reconciliation endpoints
router.patch(
  '/refunds/:refundId/process',
  requireAuth,
  requireRoles(USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN),
  processRefund
);
router.post(
  '/refunds/:refundId/retry',
  requireAuth,
  requireRoles(USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN),
  retryRefund
);
router.post(
  '/admin/reconcile',
  requireAuth,
  requireRoles(USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN),
  reconcilePayments
);

export default router;
