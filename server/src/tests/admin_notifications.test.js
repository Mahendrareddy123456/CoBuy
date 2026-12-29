import crypto from 'node:crypto';
import { beforeAll, beforeEach, describe, expect, jest, test } from '@jest/globals';
import mongoose from 'mongoose';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = crypto.randomBytes(32).toString('hex');
process.env.JWT_REFRESH_SECRET = crypto.randomBytes(32).toString('hex');

const { createApp } = await import('../app.js');
const { User, Pool, Order, Payment, Refund, Complaint, Notification, AuditLog } = await import(
  '../models/index.js'
);
const { signAccessToken } = await import('../utils/tokens.js');

const app = createApp();

let users = [];
let complaints = [];
let notifications = [];

function queryable(val) {
  return {
    select: () => queryable(val),
    sort: () => queryable(val),
    limit: () => queryable(val),
    lean: () => Promise.resolve(val),
    then: (resolve, reject) => Promise.resolve(val).then(resolve, reject),
  };
}

let custToken;
let adminToken;
let superToken;
let targetUser;

beforeAll(() => {
  jest.spyOn(User, 'findById').mockImplementation((id) =>
    queryable(users.find((u) => String(u._id) === String(id)) || null)
  );
  jest.spyOn(User, 'countDocuments').mockImplementation(async () => 4);
  jest.spyOn(Pool, 'countDocuments').mockImplementation(async () => 2);
  jest.spyOn(Order, 'countDocuments').mockImplementation(async () => 2);
  jest.spyOn(Pool, 'aggregate').mockImplementation(async () => [{ _id: 'eyewear', count: 2 }]);
  jest.spyOn(Payment, 'countDocuments').mockImplementation(async () => 3);
  jest.spyOn(Payment, 'aggregate').mockImplementation(async () => [{ _id: null, totalPaise: 500000 }]);
  jest.spyOn(Refund, 'countDocuments').mockImplementation(async () => 1);
  jest.spyOn(Complaint, 'create').mockImplementation(async (data) => {
    const doc = { _id: new mongoose.Types.ObjectId(), createdAt: new Date(), ...data };
    complaints.push(doc);
    return doc;
  });
  jest.spyOn(Notification, 'find').mockImplementation(() => queryable(notifications));
  jest.spyOn(Notification, 'findOne').mockImplementation((filter) =>
    queryable(
      notifications.find(
        (n) => String(n._id) === String(filter._id) && String(n.userId) === String(filter.userId)
      ) || null
    )
  );
  jest.spyOn(AuditLog, 'create').mockImplementation(async (data) => data);
});

beforeEach(() => {
  const mkUser = (role) => ({
    _id: new mongoose.Types.ObjectId(),
    name: role,
    role,
    permissions: role === 'SUPER_ADMIN' ? ['*'] : [],
    isActive: true,
    async save() {
      return this;
    },
  });
  const cust = mkUser('CUSTOMER');
  const admin = mkUser('ADMIN');
  const sup = mkUser('SUPER_ADMIN');
  targetUser = mkUser('CUSTOMER');
  users = [cust, admin, sup, targetUser];
  custToken = signAccessToken(cust);
  adminToken = signAccessToken(admin);
  superToken = signAccessToken(sup);
  complaints = [];
  notifications = [
    {
      _id: new mongoose.Types.ObjectId(),
      userId: cust._id,
      title: 'Pool Joined',
      message: 'A participant joined your pool.',
      isRead: false,
      createdAt: new Date(),
      async save() {
        return this;
      },
    },
  ];
});

describe('Phases 9-10 Admin Analytics, RBAC, Complaints & Notifications', () => {
  test('returns real aggregated overview metrics to ADMIN and blocks CUSTOMER', async () => {
    expect(
      (await request(app).get('/api/v1/admin/overview').set('Authorization', `Bearer ${custToken}`))
        .status
    ).toBe(403);

    const res = await request(app)
      .get('/api/v1/admin/overview')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data.metrics.grossCapturedPaise).toBe(500000);
    expect(res.body.data.categoryBreakdown.eyewear).toBe(2);
  });

  test('restricts user role elevation strictly to SUPER_ADMIN', async () => {
    expect(
      (
        await request(app)
          .patch(`/api/v1/admin/users/${targetUser._id}/role`)
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ role: 'ADMIN' })
      ).status
    ).toBe(403);

    const ok = await request(app)
      .patch(`/api/v1/admin/users/${targetUser._id}/role`)
      .set('Authorization', `Bearer ${superToken}`)
      .send({ role: 'ADMIN', permissions: ['offers:verify'] });
    expect(ok.status).toBe(200);
    expect(ok.body.data.user.role).toBe('ADMIN');
  });

  test('allows customers to submit complaints and mark own notifications read', async () => {
    const comp = await request(app)
      .post('/api/v1/admin/complaints')
      .set('Authorization', `Bearer ${custToken}`)
      .send({
        category: 'FULFILLMENT',
        subject: 'Delayed ticket',
        description: 'Booking reference has not arrived yet.',
      });
    expect(comp.status).toBe(201);
    expect(comp.body.data.complaint.status).toBe('OPEN');

    const nId = notifications[0]._id;
    const readRes = await request(app)
      .patch(`/api/v1/notifications/${nId}/read`)
      .set('Authorization', `Bearer ${custToken}`);
    expect(readRes.status).toBe(200);
    expect(readRes.body.data.notification.isRead).toBe(true);
  });
});
