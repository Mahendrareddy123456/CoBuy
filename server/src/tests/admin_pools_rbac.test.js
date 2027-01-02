import crypto from 'node:crypto';
import { beforeAll, beforeEach, describe, expect, jest, test } from '@jest/globals';
import mongoose from 'mongoose';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = crypto.randomBytes(32).toString('hex');
process.env.JWT_REFRESH_SECRET = crypto.randomBytes(32).toString('hex');

const { createApp } = await import('../app.js');
const {
  User,
  Pool,
  PoolParticipant,
  PoolEvent,
  PoolMessage,
  InventoryReservation,
  Notification,
  AuditLog,
} = await import('../models/index.js');
const { signAccessToken } = await import('../utils/tokens.js');

const app = createApp();

let users = [];
let pools = [];
let participants = [];
let events = [];
let reservations = [];
let notifications = [];
let auditLogs = [];

function queryable(val) {
  return {
    select: () => queryable(val),
    sort: () => queryable(val),
    limit: () => queryable(val),
    session: () => queryable(val),
    lean: () => Promise.resolve(val),
    then: (resolve, reject) => Promise.resolve(val).then(resolve, reject),
  };
}

let cust;
let admin;
let superAdmin;
let custToken;
let adminToken;
let superToken;
let pool;

beforeAll(() => {
  jest.spyOn(User, 'findById').mockImplementation((id) =>
    queryable(users.find((u) => String(u._id) === String(id)) || null)
  );
  jest.spyOn(User, 'find').mockImplementation((filter = {}) => {
    const ids = filter._id?.$in?.map(String);
    return queryable(users.filter((u) => !ids || ids.includes(String(u._id))));
  });
  jest.spyOn(Pool, 'find').mockImplementation((filter = {}) => {
    const matched = pools.filter((p) => {
      if (filter.status && p.status !== filter.status) return false;
      if (filter.categorySlug && p.categorySlug !== filter.categorySlug) return false;
      return true;
    });
    return queryable(matched);
  });
  jest.spyOn(Pool, 'findById').mockImplementation((id) =>
    queryable(pools.find((p) => String(p._id) === String(id)) || null)
  );
  jest.spyOn(Pool, 'deleteOne').mockImplementation(async (filter) => {
    const idx = pools.findIndex((p) => String(p._id) === String(filter._id));
    if (idx !== -1) pools.splice(idx, 1);
    return { deletedCount: idx !== -1 ? 1 : 0 };
  });
  jest.spyOn(PoolParticipant, 'find').mockImplementation((filter) =>
    queryable(participants.filter((p) => String(p.poolId) === String(filter.poolId)))
  );
  jest.spyOn(PoolParticipant, 'deleteMany').mockImplementation(async (filter) => {
    participants = participants.filter((p) => String(p.poolId) !== String(filter.poolId));
    return { deletedCount: 1 };
  });
  jest.spyOn(PoolEvent, 'deleteMany').mockImplementation(async (filter) => {
    events = events.filter((e) => String(e.poolId) !== String(filter.poolId));
    return { deletedCount: 1 };
  });
  jest.spyOn(PoolMessage, 'deleteMany').mockImplementation(async () => ({ deletedCount: 0 }));
  jest.spyOn(InventoryReservation, 'deleteMany').mockImplementation(async (filter) => {
    reservations = reservations.filter((r) => String(r.poolId) !== String(filter.poolId));
    return { deletedCount: 1 };
  });
  jest.spyOn(Notification, 'create').mockImplementation(async (data) => {
    notifications.push(data);
    return data;
  });
  jest.spyOn(AuditLog, 'create').mockImplementation(async (data) => {
    auditLogs.push(data);
    return data;
  });
});

beforeEach(() => {
  cust = { _id: new mongoose.Types.ObjectId(), name: 'Asha', email: 'asha@example.com', role: 'CUSTOMER', isActive: true };
  admin = { _id: new mongoose.Types.ObjectId(), name: 'Mod', email: 'mod@example.com', role: 'ADMIN', isActive: true };
  superAdmin = { _id: new mongoose.Types.ObjectId(), name: 'Root', email: 'root@example.com', role: 'SUPER_ADMIN', isActive: true };
  users = [cust, admin, superAdmin];
  custToken = signAccessToken(cust);
  adminToken = signAccessToken(admin);
  superToken = signAccessToken(superAdmin);

  pool = {
    _id: new mongoose.Types.ObjectId(),
    shareCode: 'ADM123',
    title: 'Lenskart 1+1 Split',
    retailer: 'Lenskart',
    city: 'Hyderabad',
    categorySlug: 'eyewear',
    creatorId: cust._id,
    status: 'OPEN',
    currentParticipants: 1,
    maxParticipants: 2,
    estimatedOriginalTotalPaise: 250000,
    createdAt: new Date(),
  };
  pools = [pool];
  participants = [{ _id: new mongoose.Types.ObjectId(), poolId: pool._id, userId: cust._id }];
  events = [{ _id: new mongoose.Types.ObjectId(), poolId: pool._id, eventType: 'POOL_CREATED' }];
  reservations = [{ _id: new mongoose.Types.ObjectId(), poolId: pool._id, status: 'RESERVED' }];
  notifications = [];
  auditLogs = [];
});

describe('Split Role Separation (Customers add; Admins only view & remove)', () => {
  test('blocks ADMIN and SUPER_ADMIN from creating, joining, or locking splits', async () => {
    for (const tok of [adminToken, superToken]) {
      expect(
        (await request(app).post('/api/v1/pools').set('Authorization', `Bearer ${tok}`).send({})).status
      ).toBe(403);
      expect(
        (await request(app).post('/api/v1/pools/requirement').set('Authorization', `Bearer ${tok}`).send({})).status
      ).toBe(403);
      expect(
        (await request(app).post(`/api/v1/pools/${pool._id}/join`).set('Authorization', `Bearer ${tok}`).send({})).status
      ).toBe(403);
      expect(
        (await request(app).post(`/api/v1/pools/${pool._id}/lock`).set('Authorization', `Bearer ${tok}`).send({})).status
      ).toBe(403);
    }
  });

  test('blocks CUSTOMER from listing or removing splits via admin APIs', async () => {
    expect(
      (await request(app).get('/api/v1/admin/pools').set('Authorization', `Bearer ${custToken}`)).status
    ).toBe(403);
    expect(
      (await request(app).delete(`/api/v1/admin/pools/${pool._id}`).set('Authorization', `Bearer ${custToken}`)).status
    ).toBe(403);
  });

  test('allows ADMIN to view and remove a split with cascade cleanup, audit log, and notification', async () => {
    const listRes = await request(app)
      .get('/api/v1/admin/pools')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.pools).toHaveLength(1);
    expect(listRes.body.data.pools[0].creator.email).toBe('asha@example.com');

    const delRes = await request(app)
      .delete(`/api/v1/admin/pools/${pool._id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(delRes.status).toBe(200);
    expect(delRes.body.data.deleted.shareCode).toBe('ADM123');
    expect(pools).toHaveLength(0);
    expect(participants).toHaveLength(0);
    expect(events).toHaveLength(0);
    expect(reservations).toHaveLength(0);
    expect(auditLogs.some((a) => a.action === 'ADMIN_POOL_REMOVED')).toBe(true);
    expect(notifications.some((n) => n.type === 'POOL_REMOVED' && String(n.userId) === String(cust._id))).toBe(true);
  });
});
