import crypto from 'node:crypto';
import { beforeAll, beforeEach, describe, expect, jest, test } from '@jest/globals';
import mongoose from 'mongoose';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = crypto.randomBytes(32).toString('hex');
process.env.JWT_REFRESH_SECRET = crypto.randomBytes(32).toString('hex');
process.env.GOOGLE_CLIENT_ID = 'test-client-id.apps.googleusercontent.com';

const verifyMock = jest.fn();
jest.unstable_mockModule('../services/googleAuth.service.js', () => ({
  isGoogleOAuthConfigured: () => Boolean(process.env.GOOGLE_CLIENT_ID),
  verifyGoogleIdToken: verifyMock,
}));

const { createApp } = await import('../app.js');
const { User, RefreshToken, AuditLog } = await import('../models/index.js');

const app = createApp();

let users = [];
let auditLogs = [];

function queryable(val) {
  return {
    select: () => queryable(val),
    then: (resolve, reject) => Promise.resolve(val).then(resolve, reject),
  };
}

function makeUser(data) {
  const doc = {
    _id: data._id || new mongoose.Types.ObjectId(),
    isActive: true,
    permissions: [],
    createdAt: new Date(),
    ...data,
    async save() {
      const idx = users.findIndex((u) => String(u._id) === String(this._id));
      if (idx === -1) users.push(this);
      else users[idx] = this;
      return this;
    },
  };
  return doc;
}

beforeAll(() => {
  jest.spyOn(User, 'findOne').mockImplementation((filter) =>
    queryable(users.find((u) => u.email === filter.email) || null)
  );
  jest.spyOn(User, 'create').mockImplementation(async (data) => {
    const doc = makeUser(data);
    users.push(doc);
    return doc;
  });
  jest.spyOn(RefreshToken, 'create').mockImplementation(async (data) => data);
  jest.spyOn(AuditLog, 'create').mockImplementation(async (data) => {
    auditLogs.push(data);
    return data;
  });
});

beforeEach(() => {
  users = [];
  auditLogs = [];
  verifyMock.mockReset();
});

describe('Google OAuth 2.0 ID Token Auth', () => {
  test('creates new CUSTOMER account with HttpOnly cookies and audit log', async () => {
    verifyMock.mockResolvedValue({
      googleId: 'g-sub-123',
      email: 'guser@example.com',
      emailVerified: true,
      name: 'Google User',
      avatarUrl: 'https://lh3.googleusercontent.com/avatar.png',
    });

    const res = await request(app)
      .post('/api/v1/auth/google')
      .send({ credential: 'x'.repeat(40) });

    expect(res.status).toBe(201);
    expect(res.body.data.user.role).toBe('CUSTOMER');
    expect(res.body.data.user.isEmailVerified).toBe(true);
    expect(res.headers['set-cookie'].some((c) => c.startsWith('cobuy_access_token='))).toBe(true);
    expect(auditLogs.some((l) => l.action === 'AUTH_GOOGLE_SIGNUP')).toBe(true);
  });

  test('rejects unverified Google email addresses', async () => {
    verifyMock.mockResolvedValue({
      googleId: 'g-sub-456',
      email: 'unverified@example.com',
      emailVerified: false,
      name: 'No Verify',
    });

    const res = await request(app)
      .post('/api/v1/auth/google')
      .send({ credential: 'x'.repeat(40) });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('GOOGLE_EMAIL_UNVERIFIED');
  });

  test('blocks auto-linking Google login into existing SUPER_ADMIN account', async () => {
    users.push(
      makeUser({
        name: 'Owner',
        email: 'admin@example.com',
        role: 'SUPER_ADMIN',
        googleId: undefined,
      })
    );
    verifyMock.mockResolvedValue({
      googleId: 'g-sub-attacker',
      email: 'admin@example.com',
      emailVerified: true,
      name: 'Admin',
    });

    const res = await request(app)
      .post('/api/v1/auth/google')
      .send({ credential: 'x'.repeat(40) });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ADMIN_GOOGLE_LINK_BLOCKED');
    expect(auditLogs.some((l) => l.action === 'AUTH_GOOGLE_ADMIN_AUTO_LINK_BLOCKED')).toBe(true);
  });

  test('rejects invalid Google ID token signatures', async () => {
    verifyMock.mockRejectedValue(new Error('Invalid token signature'));

    const res = await request(app)
      .post('/api/v1/auth/google')
      .send({ credential: 'bad'.repeat(15) });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_GOOGLE_TOKEN');
  });
});
