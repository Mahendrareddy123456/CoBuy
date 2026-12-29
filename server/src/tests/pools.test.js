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
  Category,
  Product,
  Offer,
  Pool,
  PoolParticipant,
  PoolEvent,
  InventoryReservation,
  AuditLog,
  Notification,
} = await import('../models/index.js');
const { signAccessToken } = await import('../utils/tokens.js');

const app = createApp();

let users = [];
let categories = [];
let products = [];
let offers = [];
let pools = [];
let participants = [];
let events = [];
let reservations = [];

function queryable(val) {
  return {
    select: () => queryable(val),
    sort: () => queryable(val),
    skip: () => queryable(val),
    limit: () => queryable(val),
    session: () => queryable(val),
    lean: () => Promise.resolve(val),
    then: (resolve, reject) => Promise.resolve(val).then(resolve, reject),
  };
}

function makeDoc(arr, data) {
  const doc = {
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
  return doc;
}

let userA;
let userB;
let userC;
let tokenA;
let tokenB;
let tokenC;
let verifiedOffer;
let pendingOffer;
let eyewearProd1;
let eyewearProd2;
let fashionProd;

beforeAll(() => {
  jest.spyOn(User, 'findById').mockImplementation((id) =>
    queryable(users.find((u) => String(u._id) === String(id)) || null)
  );
  jest.spyOn(User, 'find').mockImplementation((filter = {}) => {
    const ids = filter._id?.$in?.map(String);
    const matched = users.filter((u) => {
      if (ids && !ids.includes(String(u._id))) return false;
      if (filter.name && !filter.name.test(u.name)) return false;
      return true;
    });
    return queryable(matched);
  });
  jest.spyOn(Notification, 'create').mockImplementation(async (data) => data);

  jest.spyOn(Category, 'findOne').mockImplementation((filter = {}) =>
    queryable(categories.find((c) => c.slug === filter.slug && c.isActive) || null)
  );

  jest.spyOn(Offer, 'findById').mockImplementation((id) =>
    queryable(offers.find((o) => String(o._id) === String(id)) || null)
  );
  jest.spyOn(Offer, 'find').mockImplementation((filter = {}) => {
    const ids = filter._id?.$in?.map(String);
    const matched = offers.filter((o) => {
      if (ids && !ids.includes(String(o._id))) return false;
      if (filter.offerType && o.offerType !== filter.offerType) return false;
      return true;
    });
    return queryable(matched);
  });

  jest.spyOn(Product, 'findById').mockImplementation((id) =>
    queryable(products.find((p) => String(p._id) === String(id)) || null)
  );

  jest.spyOn(Pool, 'find').mockImplementation((filter = {}) => {
    const matched = pools.filter((p) => {
      if (filter.categorySlug && p.categorySlug !== filter.categorySlug) return false;
      if (filter.verifiedOfferHolder && !p.verifiedOfferHolder) return false;
      if (typeof filter.status === 'string' && p.status !== filter.status) return false;
      if (filter.status?.$in && !filter.status.$in.includes(p.status)) return false;
      return true;
    });
    return queryable(matched);
  });
  jest.spyOn(Pool, 'countDocuments').mockImplementation(async () => pools.length);
  jest.spyOn(Pool, 'findById').mockImplementation((id) =>
    queryable(pools.find((p) => String(p._id) === String(id)) || null)
  );
  jest.spyOn(Pool, 'findOne').mockImplementation((filter = {}) => {
    const found = pools.find(
      (p) =>
        (!filter._id || String(p._id) === String(filter._id)) &&
        (!filter.shareCode || p.shareCode === filter.shareCode)
    );
    return queryable(found || null);
  });
  jest.spyOn(Pool, 'create').mockImplementation(async (data) => {
    const doc = makeDoc(pools, data);
    pools.push(doc);
    return doc;
  });
  jest.spyOn(Pool, 'findOneAndUpdate').mockImplementation(async (filter, update) => {
    const pool = pools.find((p) => {
      if (String(p._id) !== String(filter._id)) return false;
      if (filter.status && p.status !== filter.status) return false;
      if (filter.$expr && p.currentParticipants >= p.maxParticipants) return false;
      return true;
    });
    if (!pool) return null;
    if (update.$inc?.currentParticipants) pool.currentParticipants += update.$inc.currentParticipants;
    if (update.$inc?.version) pool.version += update.$inc.version;
    return pool;
  });

  jest.spyOn(PoolParticipant, 'findOne').mockImplementation((filter) => {
    const found = participants.find(
      (p) =>
        String(p.poolId) === String(filter.poolId) && String(p.userId) === String(filter.userId)
    );
    return queryable(found || null);
  });
  jest.spyOn(PoolParticipant, 'find').mockImplementation((filter) => {
    const matched = participants.filter((p) => {
      if (filter.poolId && String(p.poolId) !== String(filter.poolId)) return false;
      if (filter.userId && String(p.userId) !== String(filter.userId)) return false;
      return true;
    });
    return queryable(matched);
  });
  jest.spyOn(PoolParticipant, 'create').mockImplementation(async (data) => {
    const doc = makeDoc(participants, data);
    participants.push(doc);
    return doc;
  });

  jest.spyOn(InventoryReservation, 'find').mockImplementation(() => queryable([]));
  jest.spyOn(InventoryReservation, 'create').mockImplementation(async (data) => {
    const doc = makeDoc(reservations, data);
    reservations.push(doc);
    return doc;
  });
  jest.spyOn(InventoryReservation, 'updateMany').mockImplementation(async () => ({ modifiedCount: 1 }));
  jest.spyOn(PoolEvent, 'create').mockImplementation(async (data) => {
    const doc = makeDoc(events, data);
    events.push(doc);
    return doc;
  });
  jest.spyOn(PoolEvent, 'find').mockImplementation(() => queryable(events));
  jest.spyOn(AuditLog, 'create').mockImplementation(async (data) => data);
});

beforeEach(() => {
  userA = { _id: new mongoose.Types.ObjectId(), name: 'Asha', role: 'CUSTOMER', isActive: true, isOfferHolderVerified: true };
  userB = { _id: new mongoose.Types.ObjectId(), name: 'Rohan', role: 'CUSTOMER', isActive: true, isOfferHolderVerified: false };
  userC = { _id: new mongoose.Types.ObjectId(), name: 'Kiran', role: 'CUSTOMER', isActive: true, isOfferHolderVerified: false };
  users = [userA, userB, userC];
  tokenA = signAccessToken(userA);
  tokenB = signAccessToken(userB);
  tokenC = signAccessToken(userC);

  categories = [
    makeDoc(categories, { slug: 'eyewear', name: 'Eyewear', isActive: true }),
    makeDoc(categories, { slug: 'fashion', name: 'Fashion', isActive: true }),
  ];

  verifiedOffer = makeDoc(offers, {
    title: 'Lenskart 1+1 Offer',
    offerType: '1+1',
    categorySlug: 'eyewear',
    retailer: 'Lenskart',
    city: 'Hyderabad',
    verificationStatus: 'VERIFIED',
    isActive: true,
    validUntil: new Date(Date.now() + 7 * 86_400_000),
  });
  pendingOffer = makeDoc(offers, {
    title: 'Unverified Offer',
    offerType: '1+1',
    categorySlug: 'eyewear',
    retailer: 'Store',
    verificationStatus: 'PENDING_REVIEW',
    isActive: true,
    validUntil: new Date(Date.now() + 7 * 86_400_000),
  });
  offers = [verifiedOffer, pendingOffer];

  eyewearProd1 = makeDoc(products, {
    title: 'Frame 1',
    categorySlug: 'eyewear',
    brand: 'Lenskart Air',
    city: 'Hyderabad',
    pricePaise: 250000,
    stockQuantity: 10,
    isActive: true,
  });
  eyewearProd2 = makeDoc(products, {
    title: 'Frame 2',
    categorySlug: 'eyewear',
    brand: 'Vincent Chase',
    city: 'Hyderabad',
    pricePaise: 150000,
    stockQuantity: 10,
    isActive: true,
  });
  fashionProd = makeDoc(products, {
    title: 'Sneakers',
    categorySlug: 'fashion',
    brand: 'BrandX',
    city: 'Hyderabad',
    pricePaise: 300000,
    stockQuantity: 10,
    isActive: true,
  });
  products = [eyewearProd1, eyewearProd2, fashionProd];
  pools = [];
  participants = [];
  events = [];
  reservations = [];
});

describe('Phase 5 Pooling Engine & Pricing Snapshots', () => {
  test('rejects creating a pool with an unverified offer or mismatched product category', async () => {
    const unverifiedRes = await request(app)
      .post('/api/v1/pools')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        title: 'Bad Offer Pool',
        offerId: String(pendingOffer._id),
        productId: String(eyewearProd1._id),
        minParticipants: 2,
        maxParticipants: 2,
        expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      });
    expect(unverifiedRes.status).toBe(400);
    expect(unverifiedRes.body.error.code).toBe('OFFER_NOT_VERIFIED');

    const mismatchRes = await request(app)
      .post('/api/v1/pools')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        title: 'Category Mismatch Pool',
        offerId: String(verifiedOffer._id),
        productId: String(fashionProd._id),
        minParticipants: 2,
        maxParticipants: 2,
        expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      });
    expect(mismatchRes.status).toBe(400);
    expect(mismatchRes.body.error.code).toBe('CATEGORY_MISMATCH');
  });

  test('handles atomic join, duplicate prevention, FULL transition, and immutable pricing snapshot on lock', async () => {
    const createRes = await request(app)
      .post('/api/v1/pools')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        title: 'Lenskart 1+1 Pair Hyderabad',
        offerId: String(verifiedOffer._id),
        productId: String(eyewearProd1._id),
        minParticipants: 2,
        maxParticipants: 2,
        expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      });
    expect(createRes.status).toBe(201);
    const poolId = createRes.body.data.pool._id;

    // Cannot lock before minParticipants is met
    const earlyLock = await request(app)
      .post(`/api/v1/pools/${poolId}/lock`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({});
    expect(earlyLock.status).toBe(409);

    // Creator cannot join twice
    const dupJoin = await request(app)
      .post(`/api/v1/pools/${poolId}/join`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ productId: String(eyewearProd2._id) });
    expect(dupJoin.status).toBe(409);
    expect(dupJoin.body.error.code).toBe('DUPLICATE_PARTICIPATION');

    // Second user joins -> calculates 1+1 savings & auto-transitions OPEN -> FULL
    const joinRes = await request(app)
      .post(`/api/v1/pools/${poolId}/join`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ productId: String(eyewearProd2._id) });
    expect(joinRes.status).toBe(201);
    expect(joinRes.body.data.pool.status).toBe('FULL');
    expect(joinRes.body.data.pool.currentParticipants).toBe(2);
    expect(joinRes.body.data.pool.estimatedOriginalTotalPaise).toBe(400000);
    expect(joinRes.body.data.pool.estimatedSavingsPaise).toBe(150000);

    // Third user blocked because pool is FULL
    const overflowRes = await request(app)
      .post(`/api/v1/pools/${poolId}/join`)
      .set('Authorization', `Bearer ${tokenC}`)
      .send({ productId: String(eyewearProd2._id) });
    expect(overflowRes.status).toBe(409);

    // Host locks pool -> captures immutable integer-paise pricing snapshots
    const lockRes = await request(app)
      .post(`/api/v1/pools/${poolId}/lock`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ paymentDeadlineMinutes: 45, taxPaise: 1000 });
    expect(lockRes.status).toBe(200);
    expect(lockRes.body.data.pool.status).toBe('AWAITING_PAYMENT');
    expect(lockRes.body.data.pool.pricingSnapshot.poolPayablePaise).toBe(251000);
    expect(participants[0].pricingSnapshot.payablePaise + participants[1].pricingSnapshot.payablePaise).toBe(251000);
  });

  test('live feed returns enriched pool cards with filters', async () => {
    await request(app)
      .post('/api/v1/pools')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        title: 'Verified Eyewear Pool',
        offerId: String(verifiedOffer._id),
        productId: String(eyewearProd1._id),
        minParticipants: 2,
        maxParticipants: 2,
        expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      });

    const res = await request(app).get('/api/v1/pools?category=eyewear&verifiedOnly=true');
    expect(res.status).toBe(200);
    expect(res.body.data.pools).toHaveLength(1);
    expect(res.body.data.pools[0].availableSlots).toBe(1);
    expect(res.body.data.pools[0].creator.name).toBe('Asha');
    expect(res.body.data.pools[0].offer.offerType).toBe('1+1');
  });
});
