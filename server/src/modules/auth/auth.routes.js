import { Router } from 'express';
import { USER_ROLES } from '@cobuy/shared';
import { authRateLimiter } from '../../middleware/rateLimiter.js';
import { requireAuth, requireRoles } from '../../middleware/auth.js';
import {
  adminLogin,
  adminSessionCheck,
  changePassword,
  forgotPassword,
  getMe,
  googleLogin,
  listAuditLogs,
  login,
  logout,
  refreshSession,
  resendVerification,
  resetPassword,
  signup,
  updateMe,
  verifyEmail,
} from './auth.controller.js';

const router = Router();

// Public auth endpoints (strictly rate limited)
router.post('/signup', authRateLimiter, signup);
router.post('/login', authRateLimiter, login);
router.post('/google', authRateLimiter, googleLogin);
router.post('/admin/login', authRateLimiter, adminLogin);
router.post('/refresh', authRateLimiter, refreshSession);
router.post('/logout', logout);
router.post('/verify-email', authRateLimiter, verifyEmail);
router.post('/forgot-password', authRateLimiter, forgotPassword);
router.post('/reset-password', authRateLimiter, resetPassword);

// Authenticated customer/admin endpoints
router.get('/me', requireAuth, getMe);
router.patch('/me', requireAuth, updateMe);
router.post('/change-password', requireAuth, changePassword);
router.post('/resend-verification', requireAuth, authRateLimiter, resendVerification);

// RBAC-protected admin & super-admin endpoints
router.get(
  '/admin/session',
  requireAuth,
  requireRoles(USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN),
  adminSessionCheck
);
router.get(
  '/super-admin/audit-logs',
  requireAuth,
  requireRoles(USER_ROLES.SUPER_ADMIN),
  listAuditLogs
);

export default router;
