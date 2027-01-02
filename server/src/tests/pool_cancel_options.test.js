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
  Offer,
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
let offers = [];
let pools = [];
let participants = [];
let events = [];
let messages = [];
let notifications = [];
let auditLogs = [];

function queryable(val) {
  return {
    select: () => queryable(val),
    sort: () => queryable(val),
    session: () => queryable(val),
    lean: () => Promise.resolve(val),
    then: (resolve, reject) => Promise.resolve(val).then(resolve, reject),
  };
}

function makeDoc(arr, data) {
  return {
    _id: data._id || new mongoose.Types.ObjectId(),
    createdAt: new Date(),
    version: 0,
    ...data,
    async save() {
      const idx = arr.findIndex((x) => String(x._id) === String(this._id));
      if (idx === -1) arr.push(this);
      else arr[idx] = this;
      return this;
    },
  };
}

let host;
let partner;
let hostToken;
let partnerToken;
let pool;
let pHost;
let pPartner;

beforeAll(() => {
  jest.spyOn(User, 'findById').mockImplementation((id) =>
    queryable(users.find((u) => String(u._id) === String(id)) || null)
  );
  jest.spyOn(User, 'find').mockImplementation((filter = {}) => {
    const ids = filter._id?.$in?.map(String);
    return queryable(users.filter((u) => !ids || ids.includes(String(u._id))));
  });
  jest.spyOn(Offer, 'findById').mockImplementation((id) =>
    queryable(offers.find((o) => String(o._id) === String(id)) || null)
  );
  jest.spyOn(Pool, 'findById').mockImplementation((id) =>
    queryable(pools.find((p) => String(p._id) === String(id)) || null)
  );
  jest.spyOn(Pool, 'deleteOne').mockImplementation(async (filter) => {
    pools = pools.filter((p) => String(p._id) !== String(filter._id));
    return { deletedCount: 1 };
  });
  jest.spyOn(PoolParticipant, 'findOne').mockImplementation((filter) =>
    queryable(
      participants.find((p) => {
        if (filter._id && String(p._id) !== String(filter._id)) return false;
        if (filter.poolId && String(p.poolId) !== String(filter.poolId)) return false;
        if (filter.userId && String(p.userId) !== String(filter.userId)) return false;
        return true;
      }) || null
    )
  );
  jest.spyOn(PoolParticipant, 'find').mockImplementation((filter) =>
    queryable(participants.filter((p) => String(p.poolId) === String(filter.poolId)))
  );
  jest.spyOn(PoolParticipant, 'deleteOne').mockImplementation(async (filter) => {
    participants = participants.filter((p) => String(p._id) !== String(filter._id));
    return { deletedCount: 1 };
  });
  jest.spyOn(PoolParticipant, 'deleteMany').mockImplementation(async (filter) => {
    participants = participants.filter((p) => String(p.poolId) !== String(filter.poolId));
    return { deletedCount: 1 };
  });
  jest.spyOn(InventoryReservation, 'updateMany').mockImplementation(async () => ({ modifiedCount: 1 }));
  jest.spyOn(InventoryReservation, 'deleteMany').mockImplementation(async () => ({ deletedCount: 1 }));
  jest.spyOn(PoolEvent, 'create').mockImplementation(async (data) => {
    events.push(data);
    return data;
  });
  jest.spyOn(PoolEvent, 'deleteMany').mockImplementation(async (filter) => {
    events = events.filter((e) => String(e.poolId) !== String(filter.poolId));
    return { deletedCount: 1 };
  });
  jest.spyOn(PoolMessage, 'deleteMany').mockImplementation(async (filter) => {
    messages = messages.filter((m) => String(m.poolId) !== String(filter.poolId));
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
  host = { _id: new mongoose.Types.ObjectId(), name: 'Asha', email: 'asha@example.com', role: 'CUSTOMER', isActive: true };
  partner = { _id: new mongoose.Types.ObjectId(), name: 'Ravi', email: 'ravi@example.com', role: 'CUSTOMER', isActive: true };
  users = [host, partner];
  hostToken = signAccessToken(host);
  partnerToken = signAccessToken(partner);
  offers = [];

  pool = makeDoc(pools, {
    shareCode: 'CNL123',
    title: 'Lenskart 1+1 Cancel Test',
    retailer: 'Lenskart',
    creatorId: host._id,
    status: 'FULL',
    minParticipants: 2,
    maxParticipants: 2,
    currentParticipants: 2,
    estimatedOriginalTotalPaise: 400000,
    estimatedSavingsPaise: 150000,
  });
  pools = [pool];

  pHost = makeDoc(participants, {
    poolId: pool._id,
    userId: host._id,
    originalValuePaise: 250000,
    quantity: 1,
    isCreator: true,
    status: 'JOINED',
  });
  pPartner = makeDoc(participants, {
    poolId: pool._id,
    userId: partner._id,
    originalValuePaise: 150000,
    quantity: 1,
    isCreator: false,
    status: 'JOINED',
  });
  participants = [pHost, pPartner];
  events = [];
  messages = [{ _id: new mongoose.Types.ObjectId(), poolId: pool._id, text: 'Hi!' }];
  notifications = [];
  auditLogs = [];
});

describe('Cancel pool options (cancel with partner / delete pool / leave)', () => {
  test('Option 1: host cancels with partner, reopens pool, clears chat, and notifies partner', async () => {
    const res = await request(app)
      .post(`/api/v1/pools/${pool._id}/participants/${pPartner._id}/remove`)
      .set('Authorization', `Bearer ${hostToken}`);

    expect(res.status).toBe(200);
    expect(pool.status).toBe('OPEN');
    expect(pool.currentParticipants).toBe(1);
    expect(pool.estimatedSavingsPaise).toBe(0);
    expect(participants).toHaveLength(1);
    expect(messages).toHaveLength(0);
    expect(notifications.some((n) => n.type === 'PARTICIPANT_REMOVED' && String(n.userId) === String(partner._id))).toBe(true);
  });

  test('Option 2: host completely deletes pool (cascade cleanup + audit log + notifies partner)', async () => {
    const res = await request(app)
      .delete(`/api/v1/pools/${pool._id}`)
      .set('Authorization', `Bearer ${hostToken}`);

    expect(res.status).toBe(200);
    expect(pools).toHaveLength(0);
    expect(participants).toHaveLength(0);
    expect(messages).toHaveLength(0);
    expect(auditLogs.some((a) => a.action === 'POOL_DELETED_BY_HOST')).toBe(true);
    expect(notifications.some((n) => n.type === 'POOL_CANCELLED' && String(n.userId) === String(partner._id))).toBe(true);
  });

  test('blocks non-creator partner from deleting entire pool or removing others; allows leaving', async () => {
    expect(
      (await request(app).delete(`/api/v1/pools/${pool._id}`).set('Authorization', `Bearer ${partnerToken}`)).status
    ).toBe(403);
    expect(
      (await request(app).post(`/api/v1/pools/${pool._id}/participants/${pHost._id}/remove`).set('Authorization', `Bearer ${partnerToken}`)).status
    ).toBe(403);

    const leaveRes = await request(app)
      .post(`/api/v1/pools/${pool._id}/leave`)
      .set('Authorization', `Bearer ${partnerToken}`);
    expect(leaveRes.status).toBe(200);
    expect(pool.status).toBe('OPEN');
    expect(pool.currentParticipants).toBe(1);
    expect(notifications.some((n) => n.type === 'PARTICIPANT_LEFT' && String(n.userId) === String(host._id))).toBe(true);
  });
});
