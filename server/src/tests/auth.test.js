import crypto from 'node:crypto';
import { beforeAll, beforeEach, describe, expect, jest, test } from '@jest/globals';
import mongoose from 'mongoose';
import request from 'supertest';

// Configure ephemeral test-only secrets BEFORE importing env/app modules.
process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = crypto.randomBytes(32).toString('hex');
process.env.JWT_REFRESH_SECRET = crypto.randomBytes(32).toString('hex');
process.env.JWT_ACCESS_EXPIRES_IN = '15m';
process.env.JWT_REFRESH_EXPIRES_IN = '7d';

const { createApp } = await import('../app.js');
const { User, RefreshToken, AuditLog } = await import('../models/index.js');
const { hashPassword, sha256 } = await import('../utils/tokens.js');

const app = createApp();

// Lightweight in-memory Mongoose-compatible store for deterministic unit/integration tests
// without requiring an external MongoDB daemon in CI or local sandbox.
let users = [];
let refreshTokens = [];
let auditLogs = [];

function makeUserDoc(data) {
  const doc = {
    _id: data._id || new mongoose.Types.ObjectId(),
    name: data.name,
    email: data.email.toLowerCase(),
    phone: data.phone,
    passwordHash: data.passwordHash,
    role: data.role || 'CUSTOMER',
    permissions: data.permissions || [],
    isEmailVerified: Boolean(data.isEmailVerified),
    isOfferHolderVerified: Boolean(data.isOfferHolderVerified),
    avatarUrl: data.avatarUrl || '',
    defaultCity: data.defaultCity || '',
    isActive: data.isActive !== false,
    emailVerificationTokenHash: data.emailVerificationTokenHash || null,
    emailVerificationExpiresAt: data.emailVerificationExpiresAt || null,
    passwordResetTokenHash: data.passwordResetTokenHash || null,
    passwordResetExpiresAt: data.passwordResetExpiresAt || null,
    lastLoginAt: data.lastLoginAt || null,
    createdAt: data.createdAt || new Date(),
    async save() {
      const idx = users.findIndex((u) => String(u._id) === String(this._id));
      if (idx === -1) users.push(this);
      else users[idx] = this;
      return this;
    },
  };
  return doc;
}

function makeRefreshDoc(data) {
  const doc = {
    _id: data._id || new mongoose.Types.ObjectId(),
    ...data,
    revokedAt: data.revokedAt || null,
    replacedByTokenHash: data.replacedByTokenHash || null,
    async save() {
      const idx = refreshTokens.findIndex((t) => String(t._id) === String(this._id));
      if (idx === -1) refreshTokens.push(this);
      else refreshTokens[idx] = this;
      return this;
    },
  };
  return doc;
}

function queryable(result) {
  return {
    select: () => Promise.resolve(result),
    sort: () => queryable(result),
    limit: () => queryable(result),
    lean: () => Promise.resolve(result),
    then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
  };
}

function extractCookieValue(setCookieHeaders, name) {
  const match = (setCookieHeaders || []).find((h) => h.startsWith(`${name}=`));
  if (!match) return null;
  return match.split(';')[0];
}

beforeAll(() => {
  jest.spyOn(User, 'findOne').mockImplementation((filter) => {
    const found = users.find((u) => {
      if (filter.email && u.email !== filter.email) return false;
      if (
        filter.passwordResetTokenHash &&
        u.passwordResetTokenHash !== filter.passwordResetTokenHash
      ) {
        return false;
      }
      if (
        filter.passwordResetExpiresAt?.$gt &&
        (!u.passwordResetExpiresAt || u.passwordResetExpiresAt <= filter.passwordResetExpiresAt.$gt)
      ) {
        return false;
      }
      if (
        filter.emailVerificationTokenHash &&
        u.emailVerificationTokenHash !== filter.emailVerificationTokenHash
      ) {
        return false;
      }
      if (
        filter.emailVerificationExpiresAt?.$gt &&
        (!u.emailVerificationExpiresAt ||
          u.emailVerificationExpiresAt <= filter.emailVerificationExpiresAt.$gt)
      ) {
        return false;
      }
      return true;
    });
    return queryable(found || null);
  });

  jest.spyOn(User, 'findById').mockImplementation((id) => {
    const found = users.find((u) => String(u._id) === String(id)) || null;
    return queryable(found);
  });

  jest.spyOn(User, 'create').mockImplementation(async (data) => {
    const doc = makeUserDoc(data);
    users.push(doc);
    return doc;
  });

  jest.spyOn(RefreshToken, 'create').mockImplementation(async (data) => {
    const doc = makeRefreshDoc(data);
    refreshTokens.push(doc);
    return doc;
  });

  jest.spyOn(RefreshToken, 'findOne').mockImplementation(async (filter) => {
    return refreshTokens.find((t) => t.tokenHash === filter.tokenHash) || null;
  });

  jest.spyOn(RefreshToken, 'updateMany').mockImplementation(async (filter, update) => {
    let modified = 0;
    for (const token of refreshTokens) {
      const matchFamily = !filter.familyId || token.familyId === filter.familyId;
      const matchUser = !filter.userId || String(token.userId) === String(filter.userId);
      const matchRevoked = filter.revokedAt === undefined || token.revokedAt === filter.revokedAt;
      if (matchFamily && matchUser && matchRevoked) {
        Object.assign(token, update.$set || {});
        modified += 1;
      }
    }
    return { modifiedCount: modified };
  });

  jest.spyOn(AuditLog, 'create').mockImplementation(async (data) => {
    const entry = { _id: new mongoose.Types.ObjectId(), createdAt: new Date(), ...data };
    auditLogs.push(entry);
    return entry;
  });

  jest.spyOn(AuditLog, 'find').mockImplementation(() => {
    const reversed = [...auditLogs].reverse();
    return queryable(reversed);
  });
});

beforeEach(() => {
  users = [];
  refreshTokens = [];
  auditLogs = [];
});

describe('Phase 2 Authentication, Refresh Rotation & RBAC', () => {
  test('public signup strictly assigns CUSTOMER role even if SUPER_ADMIN is injected', async () => {
    const res = await request(app).post('/api/v1/auth/signup').send({
      name: 'Priya Sharma',
      email: 'priya@example.com',
      password: 'Password123',
      role: 'SUPER_ADMIN',
      permissions: ['*'],
    });

    expect(res.status).toBe(201);
    expect(res.body.data.user.role).toBe('CUSTOMER');
    expect(res.body.data.user.permissions).toEqual([]);
    expect(res.body.data.user.passwordHash).toBeUndefined();

    const setCookies = res.headers['set-cookie'];
    expect(extractCookieValue(setCookies, 'cobuy_access_token')).toBeTruthy();
    expect(extractCookieValue(setCookies, 'cobuy_refresh_token')).toBeTruthy();
    expect(setCookies.every((c) => c.includes('HttpOnly'))).toBe(true);
    expect(auditLogs.some((l) => l.action === 'AUTH_SIGNUP')).toBe(true);
  });

  test('authenticates /auth/me via HTTP-only access cookie and rejects wrong password', async () => {
    const signupRes = await request(app).post('/api/v1/auth/signup').send({
      name: 'Arjun Rao',
      email: 'arjun@example.com',
      password: 'Password123',
    });
    const accessCookie = extractCookieValue(signupRes.headers['set-cookie'], 'cobuy_access_token');

    const meRes = await request(app).get('/api/v1/auth/me').set('Cookie', [accessCookie]);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.email).toBe('arjun@example.com');

    const badLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'arjun@example.com',
      password: 'WrongPassword1',
    });
    expect(badLogin.status).toBe(401);
    expect(auditLogs.some((l) => l.action === 'AUTH_LOGIN_FAILED')).toBe(true);
  });

  test('rotates refresh tokens and revokes entire family on reuse detection', async () => {
    const signupRes = await request(app).post('/api/v1/auth/signup').send({
      name: 'Meera Nair',
      email: 'meera@example.com',
      password: 'Password123',
    });
    const originalRefresh = extractCookieValue(
      signupRes.headers['set-cookie'],
      'cobuy_refresh_token'
    );

    // First rotation succeeds and issues a brand-new refresh token
    const rotate1 = await request(app).post('/api/v1/auth/refresh').set('Cookie', [originalRefresh]);
    expect(rotate1.status).toBe(200);
    const secondRefresh = extractCookieValue(rotate1.headers['set-cookie'], 'cobuy_refresh_token');
    expect(secondRefresh).not.toBe(originalRefresh);

    // Replaying the old (rotated) refresh token MUST fail and revoke the family!
    const replay = await request(app).post('/api/v1/auth/refresh').set('Cookie', [originalRefresh]);
    expect(replay.status).toBe(401);
    expect(replay.body.error.code).toBe('REFRESH_TOKEN_REUSED');
    expect(auditLogs.some((l) => l.action === 'AUTH_REFRESH_REUSE_DETECTED')).toBe(true);

    // Now even the newer token in the same family must be rejected
    const afterRevoke = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', [secondRefresh]);
    expect(afterRevoke.status).toBe(401);
  });

  test('enforces backend RBAC across CUSTOMER, ADMIN, and SUPER_ADMIN', async () => {
    const passwordHash = await hashPassword('AdminPass123');
    users.push(
      makeUserDoc({ name: 'Cust', email: 'c@example.com', passwordHash, role: 'CUSTOMER' }),
      makeUserDoc({ name: 'Admin', email: 'a@example.com', passwordHash, role: 'ADMIN' }),
      makeUserDoc({
        name: 'Super',
        email: 's@example.com',
        passwordHash,
        role: 'SUPER_ADMIN',
        permissions: ['*'],
      })
    );

    // Customer cannot use admin login portal
    const custPortal = await request(app).post('/api/v1/auth/admin/login').send({
      email: 'c@example.com',
      password: 'AdminPass123',
    });
    expect(custPortal.status).toBe(403);

    // Customer login succeeds, but admin endpoint returns 403
    const custLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'c@example.com',
      password: 'AdminPass123',
    });
    const custAccess = extractCookieValue(custLogin.headers['set-cookie'], 'cobuy_access_token');
    const custAdminHit = await request(app)
      .get('/api/v1/auth/admin/session')
      .set('Cookie', [custAccess]);
    expect(custAdminHit.status).toBe(403);

    // Admin can access /admin/session, but NOT /super-admin/audit-logs
    const adminLoginRes = await request(app).post('/api/v1/auth/admin/login').send({
      email: 'a@example.com',
      password: 'AdminPass123',
    });
    const adminAccess = extractCookieValue(
      adminLoginRes.headers['set-cookie'],
      'cobuy_access_token'
    );
    expect(
      (await request(app).get('/api/v1/auth/admin/session').set('Cookie', [adminAccess])).status
    ).toBe(200);
    expect(
      (await request(app).get('/api/v1/auth/super-admin/audit-logs').set('Cookie', [adminAccess]))
        .status
    ).toBe(403);

    // Super admin can access both
    const superLoginRes = await request(app).post('/api/v1/auth/admin/login').send({
      email: 's@example.com',
      password: 'AdminPass123',
    });
    const superAccess = extractCookieValue(
      superLoginRes.headers['set-cookie'],
      'cobuy_access_token'
    );
    const logsRes = await request(app)
      .get('/api/v1/auth/super-admin/audit-logs')
      .set('Cookie', [superAccess]);
    expect(logsRes.status).toBe(200);
    expect(Array.isArray(logsRes.body.data.logs)).toBe(true);
  });

  test('password reset updates password and revokes active refresh tokens', async () => {
    const rawResetToken = 'r'.repeat(48);
    const user = makeUserDoc({
      name: 'Reset User',
      email: 'reset@example.com',
      passwordHash: await hashPassword('OldPassword1'),
      passwordResetTokenHash: sha256(rawResetToken),
      passwordResetExpiresAt: new Date(Date.now() + 60_000),
    });
    users.push(user);
    refreshTokens.push(
      makeRefreshDoc({
        userId: user._id,
        tokenHash: sha256('existing-session'),
        familyId: 'fam-1',
        expiresAt: new Date(Date.now() + 60_000),
      })
    );

    const res = await request(app).post('/api/v1/auth/reset-password').send({
      token: rawResetToken,
      password: 'NewPassword9',
    });
    expect(res.status).toBe(200);
    expect(refreshTokens[0].revokedAt).not.toBeNull();

    const oldLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'reset@example.com',
      password: 'OldPassword1',
    });
    expect(oldLogin.status).toBe(401);

    const newLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'reset@example.com',
      password: 'NewPassword9',
    });
    expect(newLogin.status).toBe(200);
  });
});
