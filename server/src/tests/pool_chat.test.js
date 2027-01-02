import crypto from 'node:crypto';
import { beforeAll, beforeEach, describe, expect, jest, test } from '@jest/globals';
import mongoose from 'mongoose';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = crypto.randomBytes(32).toString('hex');
process.env.JWT_REFRESH_SECRET = crypto.randomBytes(32).toString('hex');

const { createApp } = await import('../app.js');
const { User, Pool, PoolParticipant, PoolMessage } = await import('../models/index.js');
const { signAccessToken } = await import('../utils/tokens.js');

const app = createApp();

let users = [];
let pools = [];
let participants = [];
let messages = [];

function queryable(val) {
  return {
    select: () => queryable(val),
    sort: () => queryable(val),
    limit: () => queryable(val),
    lean: () => Promise.resolve(val),
    then: (resolve, reject) => Promise.resolve(val).then(resolve, reject),
  };
}

let userA;
let userB;
let outsider;
let admin;
let tokenA;
let tokenB;
let outsiderToken;
let adminToken;
let pool;

beforeAll(() => {
  jest.spyOn(User, 'findById').mockImplementation((id) =>
    queryable(users.find((u) => String(u._id) === String(id)) || null)
  );
  jest.spyOn(Pool, 'findById').mockImplementation((id) =>
    queryable(pools.find((p) => String(p._id) === String(id)) || null)
  );
  jest.spyOn(PoolParticipant, 'findOne').mockImplementation((filter) =>
    queryable(
      participants.find(
        (p) =>
          String(p.poolId) === String(filter.poolId) &&
          String(p.userId) === String(filter.userId)
      ) || null
    )
  );
  jest.spyOn(PoolMessage, 'find').mockImplementation((filter) =>
    queryable(messages.filter((m) => String(m.poolId) === String(filter.poolId)))
  );
  jest.spyOn(PoolMessage, 'create').mockImplementation(async (data) => {
    const doc = { _id: new mongoose.Types.ObjectId(), createdAt: new Date(), ...data };
    messages.push(doc);
    return doc;
  });
});

beforeEach(() => {
  userA = { _id: new mongoose.Types.ObjectId(), name: 'Asha', role: 'CUSTOMER', isActive: true };
  userB = { _id: new mongoose.Types.ObjectId(), name: 'Ravi', role: 'CUSTOMER', isActive: true };
  outsider = { _id: new mongoose.Types.ObjectId(), name: 'Stranger', role: 'CUSTOMER', isActive: true };
  admin = { _id: new mongoose.Types.ObjectId(), name: 'Mod', role: 'ADMIN', isActive: true };
  users = [userA, userB, outsider, admin];
  tokenA = signAccessToken(userA);
  tokenB = signAccessToken(userB);
  outsiderToken = signAccessToken(outsider);
  adminToken = signAccessToken(admin);

  pool = {
    _id: new mongoose.Types.ObjectId(),
    creatorId: userA._id,
    title: 'Lenskart 1+1 Chat Test',
    status: 'FULL',
  };
  pools = [pool];
  participants = [
    { _id: new mongoose.Types.ObjectId(), poolId: pool._id, userId: userA._id, status: 'JOINED' },
    { _id: new mongoose.Types.ObjectId(), poolId: pool._id, userId: userB._id, status: 'JOINED' },
  ];
  messages = [];
});

describe('Private Pool Chat Box API', () => {
  test('blocks unauthenticated users, outsiders, and admins', async () => {
    expect((await request(app).get(`/api/v1/pools/${pool._id}/messages`)).status).toBe(401);
    expect(
      (await request(app).get(`/api/v1/pools/${pool._id}/messages`).set('Authorization', `Bearer ${outsiderToken}`)).status
    ).toBe(403);
    expect(
      (await request(app).post(`/api/v1/pools/${pool._id}/messages`).set('Authorization', `Bearer ${outsiderToken}`).send({ text: 'Hi' })).status
    ).toBe(403);
    expect(
      (await request(app).get(`/api/v1/pools/${pool._id}/messages`).set('Authorization', `Bearer ${adminToken}`)).status
    ).toBe(403);
  });

  test('lets both pool participants exchange messages with server-derived sender info', async () => {
    const sendA = await request(app)
      .post(`/api/v1/pools/${pool._id}/messages`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ text: 'Meet at Inorbit at 6pm?' });
    expect(sendA.status).toBe(201);
    expect(sendA.body.data.message.senderName).toBe('Asha');

    const sendB = await request(app)
      .post(`/api/v1/pools/${pool._id}/messages`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ text: 'Sounds good, see you there!' });
    expect(sendB.status).toBe(201);
    expect(sendB.body.data.message.senderName).toBe('Ravi');

    const listRes = await request(app)
      .get(`/api/v1/pools/${pool._id}/messages`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.messages).toHaveLength(2);
    expect(listRes.body.data.messages[1].text).toBe('Sounds good, see you there!');
  });

  test('rejects empty messages and closed pools', async () => {
    expect(
      (await request(app).post(`/api/v1/pools/${pool._id}/messages`).set('Authorization', `Bearer ${tokenA}`).send({ text: '   ' })).status
    ).toBe(400);

    pool.status = 'CANCELLED';
    expect(
      (await request(app).post(`/api/v1/pools/${pool._id}/messages`).set('Authorization', `Bearer ${tokenA}`).send({ text: 'Hello' })).status
    ).toBe(409);
  });
});
