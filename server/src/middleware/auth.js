import { USER_ROLES } from '@cobuy/shared';
import { User } from '../models/index.js';
import { ACCESS_COOKIE_NAME } from '../utils/cookies.js';
import { verifyAccessToken } from '../utils/tokens.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

function extractAccessToken(req) {
  const cookieToken = req.cookies?.[ACCESS_COOKIE_NAME];
  if (cookieToken && typeof cookieToken === 'string') {
    return cookieToken;
  }
  const authHeader = req.headers?.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return null;
}

/**
 * Verifies the caller's JWT access token and attaches fresh user state from MongoDB.
 */
export const requireAuth = asyncHandler(async (req, _res, next) => {
  const token = extractAccessToken(req);
  if (!token) {
    throw ApiError.unauthorized('Authentication required', 'AUTH_REQUIRED');
  }

  let payload;
  try {
    payload = verifyAccessToken(token);
  } catch {
    throw ApiError.unauthorized('Invalid or expired access token', 'INVALID_ACCESS_TOKEN');
  }

  const user = await User.findById(payload.sub).select('-passwordHash');
  if (!user || !user.isActive) {
    throw ApiError.unauthorized('Account is unavailable or deactivated', 'ACCOUNT_UNAVAILABLE');
  }

  req.user = user;
  req.auth = {
    userId: String(user._id),
    role: user.role,
    permissions: user.permissions ?? [],
  };
  next();
});

/**
 * Optionally populates req.user when a valid access token is present.
 * Never throws on missing/expired tokens — suited for public routes with admin extensions.
 */
export async function optionalAuth(req, _res, next) {
  const token = extractAccessToken(req);
  if (!token) return next();
  try {
    const payload = verifyAccessToken(token);
    const user = await User.findById(payload.sub).select('-passwordHash');
    if (user && user.isActive) {
      req.user = user;
      req.auth = {
        userId: String(user._id),
        role: user.role,
        permissions: user.permissions ?? [],
      };
    }
  } catch {
    // Intentionally ignore invalid tokens on optional routes.
  }
  return next();
}

/**
 * Enforces backend role-based access control.
 */
export function requireRoles(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(ApiError.unauthorized('Authentication required', 'AUTH_REQUIRED'));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(ApiError.forbidden('You do not have permission to access this resource'));
    }
    return next();
  };
}

/**
 * Enforces fine-grained permission checks (SUPER_ADMIN implicitly holds all permissions).
 */
export function requirePermissions(...requiredPermissions) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(ApiError.unauthorized('Authentication required', 'AUTH_REQUIRED'));
    }
    if (req.user.role === USER_ROLES.SUPER_ADMIN) {
      return next();
    }
    const granted = new Set(req.user.permissions ?? []);
    const missing = requiredPermissions.filter((perm) => !granted.has(perm));
    if (missing.length > 0) {
      return next(
        ApiError.forbidden(`Missing required permissions: ${missing.join(', ')}`, 'MISSING_PERMISSION')
      );
    }
    return next();
  };
}
