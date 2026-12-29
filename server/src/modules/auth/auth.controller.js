import crypto from 'node:crypto';
import { USER_ROLES } from '@cobuy/shared';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { AuditLog, RefreshToken, User } from '../../models/index.js';
import { ApiError } from '../../utils/ApiError.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import {
  generateOpaqueToken,
  hashPassword,
  parseDurationMs,
  sha256,
  signAccessToken,
  signRefreshToken,
  verifyPassword,
  verifyRefreshToken,
} from '../../utils/tokens.js';
import {
  REFRESH_COOKIE_NAME,
  clearAuthCookies,
  setAuthCookies,
} from '../../utils/cookies.js';
import { recordAuditLog } from '../../services/audit.service.js';
import {
  sendPasswordResetEmail,
  sendVerificationEmail,
} from '../../services/email.service.js';
import {
  isGoogleOAuthConfigured,
  verifyGoogleIdToken,
} from '../../services/googleAuth.service.js';
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  resetPasswordSchema,
  serializeUser,
  signupSchema,
  updateProfileSchema,
  verifyEmailSchema,
} from './auth.validators.js';

function parseOrThrow(schema, payload) {
  const result = schema.safeParse(payload);
  if (!result.success) {
    throw ApiError.badRequest(
      'Validation failed',
      result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      'VALIDATION_ERROR'
    );
  }
  return result.data;
}

async function issueSessionTokens({ req, res, user, familyId = crypto.randomUUID() }) {
  const jti = generateOpaqueToken(16);
  const accessToken = signAccessToken(user);
  const refreshToken = signRefreshToken({ userId: user._id, familyId, jti });

  const accessMaxAgeMs = parseDurationMs(env.JWT_ACCESS_EXPIRES_IN, 15 * 60_000);
  const refreshMaxAgeMs = parseDurationMs(env.JWT_REFRESH_EXPIRES_IN, 7 * 86_400_000);
  const tokenHash = sha256(refreshToken);

  await RefreshToken.create({
    userId: user._id,
    tokenHash,
    familyId,
    expiresAt: new Date(Date.now() + refreshMaxAgeMs),
    userAgent: typeof req.headers?.['user-agent'] === 'string' ? req.headers['user-agent'] : '',
    ipAddress: req.ip || '',
  });

  setAuthCookies(res, { accessToken, refreshToken, accessMaxAgeMs, refreshMaxAgeMs });
  return { tokenHash, familyId };
}

/**
 * Public customer signup. Strictly assigns CUSTOMER role regardless of client payload.
 */
export const signup = asyncHandler(async (req, res) => {
  const data = parseOrThrow(signupSchema, req.body);

  const existing = await User.findOne({ email: data.email });
  if (existing) {
    throw ApiError.conflict('An account with this email already exists', 'EMAIL_IN_USE');
  }

  const passwordHash = await hashPassword(data.password);
  const verificationToken = generateOpaqueToken(32);

  const user = await User.create({
    name: data.name,
    email: data.email,
    phone: data.phone || undefined,
    passwordHash,
    role: USER_ROLES.CUSTOMER, // Never accept client-supplied role
    permissions: [],
    defaultCity: data.defaultCity || '',
    isEmailVerified: false,
    emailVerificationTokenHash: sha256(verificationToken),
    emailVerificationExpiresAt: new Date(Date.now() + 24 * 3_600_000),
    lastLoginAt: new Date(),
  });

  await issueSessionTokens({ req, res, user });

  sendVerificationEmail({
    email: user.email,
    name: user.name,
    token: verificationToken,
  }).catch((err) => {
    logger.error('Failed to send signup verification email', {
      userId: String(user._id),
      message: err.message,
    });
  });

  await recordAuditLog({
    req,
    actorId: user._id,
    actorRole: user.role,
    action: 'AUTH_SIGNUP',
    entityType: 'User',
    entityId: user._id,
    afterState: { role: user.role, email: user.email },
  });

  res.status(201).json({
    success: true,
    data: { user: serializeUser(user) },
    message: 'Account created. Please verify your email address.',
  });
});

async function performLogin({ req, res, allowedRoles = null, actionLabel = 'AUTH_LOGIN' }) {
  const data = parseOrThrow(loginSchema, req.body);

  const user = await User.findOne({ email: data.email }).select('+passwordHash');
  if (!user || !user.isActive) {
    await recordAuditLog({
      req,
      action: `${actionLabel}_FAILED`,
      entityType: 'User',
      metadata: { email: data.email, reason: 'USER_NOT_FOUND_OR_INACTIVE' },
    });
    throw ApiError.unauthorized('Invalid email or password', 'INVALID_CREDENTIALS');
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    await recordAuditLog({
      req,
      actorId: user._id,
      actorRole: user.role,
      action: `${actionLabel}_ROLE_DENIED`,
      entityType: 'User',
      entityId: user._id,
    });
    throw ApiError.forbidden('This account is not permitted to use this login portal');
  }

  const valid = await verifyPassword(data.password, user.passwordHash);
  if (!valid) {
    await recordAuditLog({
      req,
      actorId: user._id,
      actorRole: user.role,
      action: `${actionLabel}_FAILED`,
      entityType: 'User',
      entityId: user._id,
      metadata: { reason: 'WRONG_PASSWORD' },
    });
    throw ApiError.unauthorized('Invalid email or password', 'INVALID_CREDENTIALS');
  }

  user.lastLoginAt = new Date();
  await user.save();

  await issueSessionTokens({ req, res, user });

  await recordAuditLog({
    req,
    actorId: user._id,
    actorRole: user.role,
    action: `${actionLabel}_SUCCESS`,
    entityType: 'User',
    entityId: user._id,
  });

  res.status(200).json({
    success: true,
    data: { user: serializeUser(user) },
  });
}

export const login = asyncHandler((req, res) =>
  performLogin({ req, res, allowedRoles: null, actionLabel: 'AUTH_LOGIN' })
);

export const adminLogin = asyncHandler((req, res) =>
  performLogin({
    req,
    res,
    allowedRoles: [USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN],
    actionLabel: 'AUTH_ADMIN_LOGIN',
  })
);

/**
 * Customer sign-in / sign-up via Google Identity Services ID Token.
 * Verifies cryptographic signature, audience, and email_verified server-side.
 * - New users strictly receive CUSTOMER role.
 * - Refuses to auto-link into ADMIN / SUPER_ADMIN accounts (defense-in-depth).
 */
export const googleLogin = asyncHandler(async (req, res) => {
  if (!isGoogleOAuthConfigured()) {
    return res.status(503).json({
      success: false,
      error: {
        code: 'GOOGLE_AUTH_NOT_CONFIGURED',
        message: 'Google OAuth is not configured on this server yet.',
      },
    });
  }

  const credential = typeof req.body?.credential === 'string' ? req.body.credential.trim() : '';
  if (!credential || credential.length < 20) {
    throw ApiError.badRequest('Google ID token credential is required', null, 'MISSING_GOOGLE_TOKEN');
  }

  let profile;
  try {
    profile = await verifyGoogleIdToken(credential);
  } catch {
    await recordAuditLog({
      req,
      action: 'AUTH_GOOGLE_LOGIN_FAILED',
      entityType: 'User',
      metadata: { reason: 'INVALID_ID_TOKEN' },
    });
    throw ApiError.unauthorized('Invalid or expired Google credential', 'INVALID_GOOGLE_TOKEN');
  }

  if (!profile.email || !profile.emailVerified) {
    throw ApiError.unauthorized(
      'Google account email must be verified to sign in',
      'GOOGLE_EMAIL_UNVERIFIED'
    );
  }

  let user = await User.findOne({ email: profile.email });
  let isNewUser = false;

  if (!user) {
    user = await User.create({
      name: profile.name.slice(0, 100),
      email: profile.email,
      authProvider: 'GOOGLE',
      googleId: profile.googleId,
      role: USER_ROLES.CUSTOMER, // Public Google sign-in strictly creates CUSTOMER
      permissions: [],
      isEmailVerified: true,
      avatarUrl: profile.avatarUrl || '',
      isActive: true,
      lastLoginAt: new Date(),
    });
    isNewUser = true;
  } else {
    if (!user.isActive) {
      throw ApiError.unauthorized('Account is unavailable or deactivated', 'ACCOUNT_UNAVAILABLE');
    }
    if (
      [USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN].includes(user.role) &&
      user.googleId !== profile.googleId
    ) {
      await recordAuditLog({
        req,
        actorId: user._id,
        actorRole: user.role,
        action: 'AUTH_GOOGLE_ADMIN_AUTO_LINK_BLOCKED',
        entityType: 'User',
        entityId: user._id,
      });
      throw ApiError.forbidden(
        'Administrator accounts must sign in with password via the Admin portal',
        'ADMIN_GOOGLE_LINK_BLOCKED'
      );
    }
    if (!user.googleId) {
      user.googleId = profile.googleId;
    }
    if (!user.isEmailVerified) {
      user.isEmailVerified = true;
    }
    if (!user.avatarUrl && profile.avatarUrl) {
      user.avatarUrl = profile.avatarUrl;
    }
    user.lastLoginAt = new Date();
    await user.save();
  }

  await issueSessionTokens({ req, res, user });

  await recordAuditLog({
    req,
    actorId: user._id,
    actorRole: user.role,
    action: isNewUser ? 'AUTH_GOOGLE_SIGNUP' : 'AUTH_GOOGLE_LOGIN_SUCCESS',
    entityType: 'User',
    entityId: user._id,
  });

  res.status(isNewUser ? 201 : 200).json({
    success: true,
    data: { user: serializeUser(user) },
  });
});

/**
 * Rotates refresh token stored as SHA-256 hash.
 * Detects replay/reuse of already-rotated tokens and revokes the entire token family.
 */
export const refreshSession = asyncHandler(async (req, res) => {
  const incomingToken = req.cookies?.[REFRESH_COOKIE_NAME];
  if (!incomingToken || typeof incomingToken !== 'string') {
    clearAuthCookies(res);
    throw ApiError.unauthorized('Refresh token missing', 'REFRESH_TOKEN_MISSING');
  }

  let payload;
  try {
    payload = verifyRefreshToken(incomingToken);
  } catch {
    clearAuthCookies(res);
    throw ApiError.unauthorized('Invalid or expired refresh token', 'INVALID_REFRESH_TOKEN');
  }

  const incomingHash = sha256(incomingToken);
  const stored = await RefreshToken.findOne({ tokenHash: incomingHash });

  if (!stored) {
    clearAuthCookies(res);
    throw ApiError.unauthorized('Refresh session not found', 'INVALID_REFRESH_TOKEN');
  }

  if (stored.revokedAt) {
    // Token reuse detected — revoke entire family immediately!
    await RefreshToken.updateMany(
      { familyId: stored.familyId, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
    clearAuthCookies(res);
    await recordAuditLog({
      req,
      actorId: stored.userId,
      action: 'AUTH_REFRESH_REUSE_DETECTED',
      entityType: 'RefreshToken',
      entityId: stored._id,
      metadata: { familyId: stored.familyId },
    });
    throw ApiError.unauthorized(
      'Session invalidated due to suspicious token reuse. Please sign in again.',
      'REFRESH_TOKEN_REUSED'
    );
  }

  if (stored.expiresAt <= new Date()) {
    stored.revokedAt = new Date();
    await stored.save();
    clearAuthCookies(res);
    throw ApiError.unauthorized('Refresh token expired', 'REFRESH_TOKEN_EXPIRED');
  }

  const user = await User.findById(payload.sub);
  if (!user || !user.isActive) {
    stored.revokedAt = new Date();
    await stored.save();
    clearAuthCookies(res);
    throw ApiError.unauthorized('Account unavailable', 'ACCOUNT_UNAVAILABLE');
  }

  const { tokenHash: replacementHash } = await issueSessionTokens({
    req,
    res,
    user,
    familyId: stored.familyId,
  });

  stored.revokedAt = new Date();
  stored.replacedByTokenHash = replacementHash;
  await stored.save();

  res.status(200).json({
    success: true,
    data: { user: serializeUser(user) },
  });
});

export const logout = asyncHandler(async (req, res) => {
  const incomingToken = req.cookies?.[REFRESH_COOKIE_NAME];
  let actorId = null;

  if (incomingToken && typeof incomingToken === 'string') {
    const tokenHash = sha256(incomingToken);
    const stored = await RefreshToken.findOne({ tokenHash });
    if (stored) {
      actorId = stored.userId;
      if (!stored.revokedAt) {
        stored.revokedAt = new Date();
        await stored.save();
      }
    }
  }

  clearAuthCookies(res);

  if (actorId) {
    await recordAuditLog({
      req,
      actorId,
      action: 'AUTH_LOGOUT',
      entityType: 'User',
      entityId: actorId,
    });
  }

  res.status(200).json({
    success: true,
    message: 'Signed out successfully',
  });
});

export const getMe = asyncHandler(async (req, res) => {
  res.status(200).json({
    success: true,
    data: { user: serializeUser(req.user) },
  });
});

export const updateMe = asyncHandler(async (req, res) => {
  const data = parseOrThrow(updateProfileSchema, req.body);
  const before = { name: req.user.name, phone: req.user.phone, defaultCity: req.user.defaultCity };

  if (data.name !== undefined) req.user.name = data.name;
  if (data.phone !== undefined) req.user.phone = data.phone;
  if (data.defaultCity !== undefined) req.user.defaultCity = data.defaultCity;

  await req.user.save();

  await recordAuditLog({
    req,
    actorId: req.user._id,
    actorRole: req.user.role,
    action: 'USER_PROFILE_UPDATED',
    entityType: 'User',
    entityId: req.user._id,
    beforeState: before,
    afterState: {
      name: req.user.name,
      phone: req.user.phone,
      defaultCity: req.user.defaultCity,
    },
  });

  res.status(200).json({
    success: true,
    data: { user: serializeUser(req.user) },
  });
});

export const changePassword = asyncHandler(async (req, res) => {
  const data = parseOrThrow(changePasswordSchema, req.body);
  const user = await User.findById(req.user._id).select('+passwordHash');

  const valid = await verifyPassword(data.currentPassword, user.passwordHash);
  if (!valid) {
    throw ApiError.unauthorized('Current password is incorrect', 'INVALID_CURRENT_PASSWORD');
  }

  user.passwordHash = await hashPassword(data.newPassword);
  await user.save();

  // Revoke all refresh tokens across devices after password change.
  await RefreshToken.updateMany(
    { userId: user._id, revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );

  await issueSessionTokens({ req, res, user });

  await recordAuditLog({
    req,
    actorId: user._id,
    actorRole: user.role,
    action: 'AUTH_PASSWORD_CHANGED',
    entityType: 'User',
    entityId: user._id,
  });

  res.status(200).json({
    success: true,
    message: 'Password updated successfully',
  });
});

export const verifyEmail = asyncHandler(async (req, res) => {
  const data = parseOrThrow(verifyEmailSchema, req.body);
  const tokenHash = sha256(data.token);

  const user = await User.findOne({
    emailVerificationTokenHash: tokenHash,
    emailVerificationExpiresAt: { $gt: new Date() },
  }).select('+emailVerificationTokenHash +emailVerificationExpiresAt');

  if (!user) {
    throw ApiError.badRequest('Verification link is invalid or expired', null, 'INVALID_TOKEN');
  }

  user.isEmailVerified = true;
  user.emailVerificationTokenHash = null;
  user.emailVerificationExpiresAt = null;
  await user.save();

  await recordAuditLog({
    req,
    actorId: user._id,
    actorRole: user.role,
    action: 'AUTH_EMAIL_VERIFIED',
    entityType: 'User',
    entityId: user._id,
  });

  res.status(200).json({
    success: true,
    data: { user: serializeUser(user) },
    message: 'Email verified successfully',
  });
});

export const resendVerification = asyncHandler(async (req, res) => {
  if (req.user.isEmailVerified) {
    return res.status(200).json({
      success: true,
      message: 'Email is already verified',
    });
  }

  const verificationToken = generateOpaqueToken(32);
  req.user.emailVerificationTokenHash = sha256(verificationToken);
  req.user.emailVerificationExpiresAt = new Date(Date.now() + 24 * 3_600_000);
  await req.user.save();

  let mailResult = { delivered: false };
  try {
    mailResult = await sendVerificationEmail({
      email: req.user.email,
      name: req.user.name,
      token: verificationToken,
    });
  } catch (err) {
    logger.error('Failed to resend verification email', {
      userId: String(req.user._id),
      message: err.message,
    });
    return res.status(502).json({
      success: false,
      error: {
        code: 'EMAIL_DELIVERY_FAILED',
        message: 'Could not send verification email right now. Check server email provider logs.',
      },
    });
  }

  res.status(200).json({
    success: true,
    delivered: mailResult.delivered,
    message: mailResult.delivered
      ? 'Verification email sent.'
      : 'Verification link generated. Configure BREVO_API_KEY, RESEND_API_KEY, or SMTP to deliver emails.',
  });
});

export const forgotPassword = asyncHandler(async (req, res) => {
  const data = parseOrThrow(forgotPasswordSchema, req.body);

  // Always return a generic response to prevent account enumeration.
  const user = await User.findOne({ email: data.email });
  if (user && user.isActive) {
    const resetToken = generateOpaqueToken(32);
    user.passwordResetTokenHash = sha256(resetToken);
    user.passwordResetExpiresAt = new Date(Date.now() + 30 * 60_000);
    await user.save();

    sendPasswordResetEmail({
      email: user.email,
      name: user.name,
      token: resetToken,
    }).catch((err) => {
      logger.error('Failed to send password reset email', {
        userId: String(user._id),
        message: err.message,
      });
    });

    await recordAuditLog({
      req,
      actorId: user._id,
      actorRole: user.role,
      action: 'AUTH_PASSWORD_RESET_REQUESTED',
      entityType: 'User',
      entityId: user._id,
    });
  }

  res.status(200).json({
    success: true,
    message: 'If an account matches that email, password reset instructions have been sent.',
  });
});

export const resetPassword = asyncHandler(async (req, res) => {
  const data = parseOrThrow(resetPasswordSchema, req.body);
  const tokenHash = sha256(data.token);

  const user = await User.findOne({
    passwordResetTokenHash: tokenHash,
    passwordResetExpiresAt: { $gt: new Date() },
  }).select('+passwordResetTokenHash +passwordResetExpiresAt +passwordHash');

  if (!user) {
    throw ApiError.badRequest('Reset link is invalid or expired', null, 'INVALID_TOKEN');
  }

  user.passwordHash = await hashPassword(data.password);
  user.passwordResetTokenHash = null;
  user.passwordResetExpiresAt = null;
  await user.save();

  // Revoke all active refresh tokens upon password reset.
  await RefreshToken.updateMany(
    { userId: user._id, revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );
  clearAuthCookies(res);

  await recordAuditLog({
    req,
    actorId: user._id,
    actorRole: user.role,
    action: 'AUTH_PASSWORD_RESET_COMPLETED',
    entityType: 'User',
    entityId: user._id,
  });

  res.status(200).json({
    success: true,
    message: 'Password reset successfully. Please sign in with your new password.',
  });
});

export const adminSessionCheck = asyncHandler(async (req, res) => {
  res.status(200).json({
    success: true,
    data: { user: serializeUser(req.user), portal: 'ADMIN' },
  });
});

export const listAuditLogs = asyncHandler(async (req, res) => {
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
  const logs = await AuditLog.find({}).sort({ createdAt: -1 }).limit(limit).lean();
  res.status(200).json({
    success: true,
    data: { logs },
  });
});
