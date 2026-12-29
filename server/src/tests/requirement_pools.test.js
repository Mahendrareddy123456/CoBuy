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
  Offer,
  Product,
  Pool,
  PoolParticipant,
  PoolEvent,
  InventoryReservation,
  Notification,
} = await import('../models/index.js');
const { signAccessToken } = await import('../utils/tokens.js');

const app = createApp();

let users = [];
let categories = [];
let offers = [];
let products = [];
let pools = [];
let participants = [];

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

beforeAll(() => {
  jest.spyOn(User, 'findById').mockImplementation((id) =>
    queryable(users.find((u) => String(u._id) === String(id)) || null)
  );
  jest.spyOn(User, 'find').mockImplementation((filter = {}) => {
    const ids = filter._id?.$in?.map(String);
    return queryable(users.filter((u) => !ids || ids.includes(String(u._id))));
  });
  jest.spyOn(Notification, 'create').mockImplementation(async (data) => data);
  jest.spyOn(Category, 'findOne').mockImplementation((filter) =>
    queryable(categories.find((c) => c.slug === filter.slug && c.isActive) || null)
  );
  jest.spyOn(Offer, 'create').mockImplementation(async (data) => {
    const doc = makeDoc(offers, data);
    offers.push(doc);
    return doc;
  });
  jest.spyOn(Offer, 'findById').mockImplementation((id) =>
    queryable(offers.find((o) => String(o._id) === String(id)) || null)
  );
  jest.spyOn(Product, 'create').mockImplementation(async (data) => {
    const doc = makeDoc(products, data);
    products.push(doc);
    return doc;
  });
  jest.spyOn(Product, 'findById').mockImplementation((id) =>
    queryable(products.find((p) => String(p._id) === String(id)) || null)
  );
  jest.spyOn(Pool, 'create').mockImplementation(async (data) => {
    const doc = makeDoc(pools, data);
    pools.push(doc);
    return doc;
  });
  jest.spyOn(Pool, 'findById').mockImplementation((id) =>
    queryable(pools.find((p) => String(p._id) === String(id)) || null)
  );
  jest.spyOn(Pool, 'findOneAndUpdate').mockImplementation(async (filter, update) => {
    const pool = pools.find((p) => String(p._id) === String(filter._id) && p.status === filter.status);
    if (!pool) return null;
    pool.currentParticipants += update.$inc?.currentParticipants || 0;
    pool.version += update.$inc?.version || 0;
    return pool;
  });
  jest.spyOn(PoolParticipant, 'findOne').mockImplementation((filter) =>
    queryable(
      participants.find(
        (p) =>
          String(p.poolId) === String(filter.poolId) &&
          (filter.userId ? String(p.userId) === String(filter.userId) : true) &&
          (filter.isCreator !== undefined ? p.isCreator === filter.isCreator : true)
      ) || null
    )
  );
  jest.spyOn(PoolParticipant, 'find').mockImplementation((filter) =>
    queryable(participants.filter((p) => String(p.poolId) === String(filter.poolId)))
  );
  jest.spyOn(PoolParticipant, 'create').mockImplementation(async (data) => {
    const doc = makeDoc(participants, data);
    participants.push(doc);
    return doc;
  });
  jest.spyOn(InventoryReservation, 'create').mockImplementation(async (data) => data);
  jest.spyOn(PoolEvent, 'create').mockImplementation(async (data) => data);
});

beforeEach(() => {
  users = [];
  categories = [makeDoc(categories, { slug: 'eyewear', isActive: true })];
  offers = [];
  products = [];
  pools = [];
  participants = [];
});

describe('Customer Requirement Pools & Custom Join', () => {
  test('lets customers post a requirement directly and another customer join with customItem', async () => {
    const host = { _id: new mongoose.Types.ObjectId(), role: 'CUSTOMER', isActive: true };
    const partner = { _id: new mongoose.Types.ObjectId(), role: 'CUSTOMER', isActive: true };
    users = [host, partner];

    const createRes = await request(app)
      .post('/api/v1/pools/requirement')
      .set('Authorization', `Bearer ${signAccessToken(host)}`)
      .send({
        title: 'Need 1 partner for Lenskart 1+1',
        categorySlug: 'eyewear',
        retailer: 'Lenskart',
        mallOrVenue: 'Inorbit Mall',
        city: 'Hyderabad',
        offerType: '1+1',
        itemTitle: 'Blue Cut Frame',
        itemPricePaise: 250000,
        minParticipants: 2,
        maxParticipants: 2,
        expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
        eyewearDetails: { productType: 'eyeglasses', frameShape: 'Rectangle' },
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.data.offer.verificationStatus).toBe('PENDING_REVIEW');
    expect(createRes.body.data.pool.verifiedOfferHolder).toBe(false);
    const poolId = createRes.body.data.pool._id;

    // Second customer joins by entering their own item & price
    const joinRes = await request(app)
      .post(`/api/v1/pools/${poolId}/join`)
      .set('Authorization', `Bearer ${signAccessToken(partner)}`)
      .send({
        customItem: {
          title: 'Polarized Sunglasses',
          pricePaise: 150000,
        },
      });

    expect(joinRes.status).toBe(201);
    expect(joinRes.body.data.pool.status).toBe('FULL');
    expect(joinRes.body.data.pool.estimatedOriginalTotalPaise).toBe(400000);
    expect(joinRes.body.data.pool.estimatedSavingsPaise).toBe(150000);
  });

  test('rejects missing category-specific fields and float itemPricePaise', async () => {
    const host = { _id: new mongoose.Types.ObjectId(), role: 'CUSTOMER', isActive: true };
    users = [host];

    const missingDetails = await request(app)
      .post('/api/v1/pools/requirement')
      .set('Authorization', `Bearer ${signAccessToken(host)}`)
      .send({
        title: 'Bad Eyewear Post',
        categorySlug: 'eyewear',
        retailer: 'Lenskart',
        city: 'Hyderabad',
        offerType: '1+1',
        itemTitle: 'Frame',
        itemPricePaise: 200000,
        expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      });
    expect(missingDetails.status).toBe(400);

    const floatPrice = await request(app)
      .post('/api/v1/pools/requirement')
      .set('Authorization', `Bearer ${signAccessToken(host)}`)
      .send({
        title: 'Float Price Post',
        categorySlug: 'eyewear',
        retailer: 'Lenskart',
        city: 'Hyderabad',
        offerType: '1+1',
        itemTitle: 'Frame',
        itemPricePaise: 1999.5,
        expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
        eyewearDetails: { productType: 'eyeglasses', frameShape: 'Round' },
      });
    expect(floatPrice.status).toBe(400);
  });
});
