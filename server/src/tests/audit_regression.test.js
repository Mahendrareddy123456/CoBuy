import crypto from 'node:crypto';
import { beforeAll, beforeEach, describe, expect, jest, test } from '@jest/globals';
import mongoose from 'mongoose';
import request from 'supertest';
import { OFFER_TYPES, calculatePoolPricing } from '@cobuy/shared';

const TEST_WEBHOOK_SECRET = crypto.randomBytes(16).toString('hex');

process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = crypto.randomBytes(32).toString('hex');
process.env.JWT_REFRESH_SECRET = crypto.randomBytes(32).toString('hex');
process.env.RAZORPAY_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;

const { createApp } = await import('../app.js');
const { computePoolPricing } = await import('../services/pricing.service.js');
const { sanitizeRequest } = await import('../middleware/sanitize.js');
const { errorHandler } = await import('../middleware/errorHandler.js');
const {
  User,
  Category,
  Offer,
  Product,
  Pool,
  PoolParticipant,
  PoolEvent,
  InventoryReservation,
  Payment,
  AuditLog,
  Notification,
} = await import('../models/index.js');
const { signAccessToken } = await import('../utils/tokens.js');

const app = createApp();

let users = [];
let pools = [];
let participants = [];
let payments = [];
let offers = [];
let products = [];
let categories = [];
let auditLogs = [];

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
  jest.spyOn(Offer, 'findById').mockImplementation((id) =>
    queryable(offers.find((o) => String(o._id) === String(id)) || null)
  );
  jest.spyOn(Product, 'findById').mockImplementation((id) =>
    queryable(products.find((p) => String(p._id) === String(id)) || null)
  );
  jest.spyOn(Pool, 'findById').mockImplementation((id) =>
    queryable(pools.find((p) => String(p._id) === String(id)) || null)
  );
  jest.spyOn(Pool, 'findOneAndUpdate').mockImplementation(async (filter, update) => {
    const pool = pools.find((p) => {
      if (String(p._id) !== String(filter._id)) return false;
      if (filter.status && p.status !== filter.status) return false;
      if (filter.$expr && p.currentParticipants >= p.maxParticipants) return false;
      return true;
    });
    if (!pool) return null;
    pool.currentParticipants += update.$inc?.currentParticipants || 0;
    pool.version += update.$inc?.version || 0;
    return pool;
  });
  jest.spyOn(PoolParticipant, 'findOne').mockImplementation((filter) =>
    queryable(
      participants.find(
        (p) =>
          String(p.poolId) === String(filter.poolId) && String(p.userId) === String(filter.userId)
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
  jest.spyOn(InventoryReservation, 'find').mockImplementation(() => queryable([]));
  jest.spyOn(InventoryReservation, 'updateMany').mockImplementation(async () => ({ modifiedCount: 0 }));
  jest.spyOn(InventoryReservation, 'create').mockImplementation(async (data) => data);
  jest.spyOn(PoolEvent, 'create').mockImplementation(async (data) => data);
  jest.spyOn(Payment, 'findOne').mockImplementation((filter) =>
    queryable(payments.find((p) => p.razorpayOrderId === filter.razorpayOrderId) || null)
  );
  jest.spyOn(AuditLog, 'create').mockImplementation(async (data) => {
    auditLogs.push(data);
    return data;
  });
});

beforeEach(() => {
  users = [];
  pools = [];
  participants = [];
  payments = [];
  offers = [];
  products = [];
  categories = [];
  auditLogs = [];
});

describe('Phase 12 Production Readiness Audit Regression Tests', () => {
  test('multi-quantity 1+1 pricing expands individual units and reconciles exact paise', () => {
    // 2 buyers, each buying qty 2: A has 2x1500, B has 2x1000 -> 4 units total -> 2 free (1000+1000 = 2000)
    const pricing = computePoolPricing({
      offer: { offerType: OFFER_TYPES.ONE_PLUS_ONE },
      participants: [
        { _id: 'p1', userId: 'u1', originalValuePaise: 150000, quantity: 2, status: 'JOINED' },
        { _id: 'p2', userId: 'u2', originalValuePaise: 100000, quantity: 2, status: 'JOINED' },
      ],
      taxPaise: 333,
      shippingPaise: 99,
      platformFeePaise: 77,
    });

    expect(pricing.totalOriginalPaise).toBe(500000);
    expect(pricing.totalDiscountPaise).toBe(200000);
    const sumPayable = pricing.breakdown.reduce((s, r) => s + r.payablePaise, 0);
    expect(sumPayable).toBe(pricing.poolPayablePaise);
    expect(pricing.poolPayablePaise).toBe(300000 + 333 + 99 + 77);
  });

  test('3-way odd-paise rounding reconciles strictly to pool payable total', () => {
    const pricing = calculatePoolPricing({
      offerType: OFFER_TYPES.PERCENTAGE_DISCOUNT,
      discountPercent: 33,
      taxPaise: 101,
      shippingPaise: 100,
      platformFeePaise: 50,
      items: [
        { label: 'A', originalValuePaise: 10000 },
        { label: 'B', originalValuePaise: 10000 },
        { label: 'C', originalValuePaise: 10000 },
      ],
    });
    const sumPayable = pricing.breakdown.reduce((s, r) => s + r.payablePaise, 0);
    expect(sumPayable).toBe(pricing.poolPayablePaise);
  });

  test('rejects webhook capture when captured amount does not match server payment order amount', async () => {
    const pay = makeDoc(payments, {
      poolId: new mongoose.Types.ObjectId(),
      participantId: new mongoose.Types.ObjectId(),
      userId: new mongoose.Types.ObjectId(),
      razorpayOrderId: 'order_tamper_1',
      amountPaise: 150000,
      currency: 'INR',
      status: 'CREATED',
    });
    payments.push(pay);

    const payload = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: { id: 'pay_tamper_1', order_id: 'order_tamper_1', amount: 100, currency: 'INR' },
        },
      },
    });
    const sig = crypto.createHmac('sha256', TEST_WEBHOOK_SECRET).update(payload).digest('hex');

    const res = await request(app)
      .post('/api/v1/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', sig)
      .send(payload);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('WEBHOOK_AMOUNT_MISMATCH');
    expect(pay.status).toBe('CREATED');
    expect(auditLogs.some((l) => l.action === 'PAYMENT_WEBHOOK_AMOUNT_MISMATCH')).toBe(true);
  });

  test('concurrent joins against the last slot allow strictly one winner', async () => {
    const u1 = { _id: new mongoose.Types.ObjectId(), role: 'CUSTOMER', isActive: true };
    const u2 = { _id: new mongoose.Types.ObjectId(), role: 'CUSTOMER', isActive: true };
    const u3 = { _id: new mongoose.Types.ObjectId(), role: 'CUSTOMER', isActive: true };
    users = [u1, u2, u3];

    const offer = makeDoc(offers, {
      offerType: '1+1',
      categorySlug: 'eyewear',
      verificationStatus: 'VERIFIED',
      isActive: true,
      validUntil: new Date(Date.now() + 86_400_000),
    });
    offers = [offer];

    const product = makeDoc(products, {
      title: 'Frame',
      categorySlug: 'eyewear',
      pricePaise: 100000,
      stockQuantity: 10,
      isActive: true,
    });
    products = [product];

    const pool = makeDoc(pools, {
      offerId: offer._id,
      categorySlug: 'eyewear',
      status: 'OPEN',
      minParticipants: 2,
      maxParticipants: 2,
      currentParticipants: 1,
      expiresAt: new Date(Date.now() + 86_400_000),
    });
    pools = [pool];

    const [r1, r2, r3] = await Promise.all([
      request(app)
        .post(`/api/v1/pools/${pool._id}/join`)
        .set('Authorization', `Bearer ${signAccessToken(u1)}`)
        .send({ productId: String(product._id) }),
      request(app)
        .post(`/api/v1/pools/${pool._id}/join`)
        .set('Authorization', `Bearer ${signAccessToken(u2)}`)
        .send({ productId: String(product._id) }),
      request(app)
        .post(`/api/v1/pools/${pool._id}/join`)
        .set('Authorization', `Bearer ${signAccessToken(u3)}`)
        .send({ productId: String(product._id) }),
    ]);

    const statuses = [r1.status, r2.status, r3.status];
    expect(statuses.filter((s) => s === 201)).toHaveLength(1);
    expect(statuses.filter((s) => s === 409)).toHaveLength(2);
    expect(pool.currentParticipants).toBe(2);
    expect(pool.status).toBe('FULL');
  });

  test('disallowed CORS origin returns 403 instead of 500', async () => {
    const res = await request(app)
      .get('/api/v1/health')
      .set('Origin', 'https://evil.example.com');
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('CORS_BLOCKED');
  });

  test('enforces offer maxParticipants ceiling when creating a pool', async () => {
    const creator = { _id: new mongoose.Types.ObjectId(), role: 'CUSTOMER', isActive: true };
    users = [creator];
    categories = [makeDoc(categories, { slug: 'eyewear', isActive: true })];
    const offer = makeDoc(offers, {
      offerType: '1+1',
      categorySlug: 'eyewear',
      verificationStatus: 'VERIFIED',
      isActive: true,
      minParticipants: 2,
      maxParticipants: 2,
      validUntil: new Date(Date.now() + 86_400_000),
    });
    offers = [offer];
    const product = makeDoc(products, {
      categorySlug: 'eyewear',
      pricePaise: 100000,
      stockQuantity: 10,
      isActive: true,
    });
    products = [product];

    const res = await request(app)
      .post('/api/v1/pools')
      .set('Authorization', `Bearer ${signAccessToken(creator)}`)
      .send({
        title: 'Over Limit Pool',
        offerId: String(offer._id),
        productId: String(product._id),
        minParticipants: 2,
        maxParticipants: 5,
        expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('OFFER_CAPACITY_EXCEEDED');
  });

  test('NoSQL sanitizer removes $, dotted, __proto__, constructor, and prototype keys', () => {
    const req = {
      body: {
        email: 'ok@example.com',
        $ne: '',
        'a.b': 'dot',
        constructor: { bad: 1 },
        prototype: { bad: 2 },
      },
      query: { $gt: 0 },
      params: {},
    };
    sanitizeRequest(req, {}, () => {});
    expect(req.body).toEqual({ email: 'ok@example.com' });
    expect(req.query).toEqual({});
  });

  test('errorHandler maps Mongoose CastError to 400 and duplicate key 11000 to 409', () => {
    const makeRes = () => {
      const out = { statusCode: 0, body: null };
      return {
        out,
        status(code) {
          out.statusCode = code;
          return this;
        },
        json(data) {
          out.body = data;
          return this;
        },
      };
    };

    const r1 = makeRes();
    errorHandler({ name: 'CastError', message: 'bad id' }, { id: '1' }, r1, () => {});
    expect(r1.out.statusCode).toBe(400);
    expect(r1.out.body.error.code).toBe('INVALID_ID');

    const r2 = makeRes();
    errorHandler({ code: 11000, keyPattern: { email: 1 } }, { id: '2' }, r2, () => {});
    expect(r2.out.statusCode).toBe(409);
    expect(r2.out.body.error.code).toBe('DUPLICATE_KEY');
  });
});
