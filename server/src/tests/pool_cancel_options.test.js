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
    excludedUserIds: [],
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
let partner1;
let partner2;
let outsider;
let hostToken;
let partner1Token;
let outsiderToken;
let pool;
let pHost;
let pPartner1;
let pPartner2;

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
  partner1 = { _id: new mongoose.Types.ObjectId(), name: 'Ravi', email: 'ravi@example.com', role: 'CUSTOMER', isActive: true };
  partner2 = { _id: new mongoose.Types.ObjectId(), name: 'Meera', email: 'meera@example.com', role: 'CUSTOMER', isActive: true };
  outsider = { _id: new mongoose.Types.ObjectId(), name: 'Stranger', email: 's@example.com', role: 'CUSTOMER', isActive: true };
  users = [host, partner1, partner2, outsider];
  hostToken = signAccessToken(host);
  partner1Token = signAccessToken(partner1);
  outsiderToken = signAccessToken(outsider);
  offers = [];

  pool = makeDoc(pools, {
    shareCode: 'CNL123',
    title: 'Lenskart 1+1 Cancel Test',
    retailer: 'Lenskart',
    creatorId: host._id,
    status: 'FULL',
    minParticipants: 2,
    maxParticipants: 3,
    currentParticipants: 3,
    estimatedOriginalTotalPaise: 550000,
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
  pPartner1 = makeDoc(participants, {
    poolId: pool._id,
    userId: partner1._id,
    originalValuePaise: 150000,
    quantity: 1,
    isCreator: false,
    status: 'JOINED',
  });
  pPartner2 = makeDoc(participants, {
    poolId: pool._id,
    userId: partner2._id,
    originalValuePaise: 150000,
    quantity: 1,
    isCreator: false,
    status: 'JOINED',
  });
  participants = [pHost, pPartner1, pPartner2];
  events = [];
  messages = [{ _id: new mongoose.Types.ObjectId(), poolId: pool._id, text: 'Hi!' }];
  notifications = [];
  auditLogs = [];
});

describe('Cancel Pool — Leave match, Exit pool completely, Delete empty pool', () => {
  test('1. Leave this match disconnects only the selected pair and keeps remaining pool active', async () => {
    const res = await request(app)
      .post(`/api/v1/pools/${pool._id}/leave-match`)
      .set('Authorization', `Bearer ${hostToken}`)
      .send({ participantId: String(pPartner1._id) });

    expect(res.status).toBe(200);
    expect(pool.status).toBe('FULL');
    expect(participants).toHaveLength(3);
    expect(pHost.excludedUserIds.map(String)).toContain(String(partner1._id));
    expect(pPartner1.excludedUserIds.map(String)).toContain(String(host._id));
    // Partner 2 is completely unaffected
    expect(pPartner2.excludedUserIds).toHaveLength(0);
    expect(events.some((e) => e.eventType === 'MATCH_LEFT')).toBe(true);
    expect(
      notifications.some((n) => n.type === 'MATCH_LEFT' && String(n.userId) === String(partner1._id))
    ).toBe(true);
  });

  test('2. Exit pool completely removes only current user, transfers host if creator leaves, and keeps pool active', async () => {
    const res = await request(app)
      .post(`/api/v1/pools/${pool._id}/leave`)
      .set('Authorization', `Bearer ${hostToken}`);

    expect(res.status).toBe(200);
    expect(pools).toHaveLength(1);
    expect(pool.status).toBe('OPEN');
    expect(pool.currentParticipants).toBe(2);
    expect(participants).toHaveLength(2);
    // Ownership transferred so remaining participants can continue using the pool
    expect(String(pool.creatorId)).toBe(String(partner1._id));
    expect(pPartner1.isCreator).toBe(true);
    expect(
      notifications.some((n) => n.type === 'PARTICIPANT_LEFT' && String(n.userId) === String(partner1._id))
    ).toBe(true);
  });

  test('3. Delete Pool is blocked when others remain, and succeeds only for empty pool', async () => {
    // Non-creator / outsider cannot delete or leave match
    expect(
      (await request(app).post(`/api/v1/pools/${pool._id}/leave-match`).set('Authorization', `Bearer ${outsiderToken}`).send({ participantId: String(pPartner1._id) })).status
    ).toBe(403);
    expect(
      (await request(app).delete(`/api/v1/pools/${pool._id}`).set('Authorization', `Bearer ${partner1Token}`)).status
    ).toBe(403);

    // Host cannot delete while others are still in the pool
    expect(
      (await request(app).delete(`/api/v1/pools/${pool._id}`).set('Authorization', `Bearer ${hostToken}`)).status
    ).toBe(409);

    // Empty pool -> host deletes cleanly after confirmation
    participants = [pHost];
    pool.currentParticipants = 1;
    const delRes = await request(app)
      .delete(`/api/v1/pools/${pool._id}`)
      .set('Authorization', `Bearer ${hostToken}`);
    expect(delRes.status).toBe(200);
    expect(pools).toHaveLength(0);
    expect(participants).toHaveLength(0);
    expect(messages).toHaveLength(0);
    expect(auditLogs.some((a) => a.action === 'POOL_DELETED_BY_HOST')).toBe(true);
  });
});
