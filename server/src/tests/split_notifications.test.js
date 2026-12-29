import crypto from 'node:crypto';
import { beforeAll, beforeEach, describe, expect, jest, test } from '@jest/globals';
import mongoose from 'mongoose';
import request from 'supertest';

const TEST_KEY_SECRET = crypto.randomBytes(16).toString('hex');
const TEST_WEBHOOK_SECRET = crypto.randomBytes(16).toString('hex');

process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = crypto.randomBytes(32).toString('hex');
process.env.JWT_REFRESH_SECRET = crypto.randomBytes(32).toString('hex');
process.env.RAZORPAY_KEY_ID = 'rzp_test_unit_placeholder';
process.env.RAZORPAY_KEY_SECRET = TEST_KEY_SECRET;
process.env.RAZORPAY_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;

const { createApp } = await import('../app.js');
const { escapeHtml } = await import('../services/email.service.js');
const {
  User,
  Offer,
  Product,
  Pool,
  PoolParticipant,
  PoolEvent,
  InventoryReservation,
  Payment,
  Order,
  OrderItem,
  Fulfillment,
  Notification,
  AuditLog,
} = await import('../models/index.js');
const { signAccessToken } = await import('../utils/tokens.js');

const app = createApp();

let users = [];
let offers = [];
let products = [];
let pools = [];
let participants = [];
let payments = [];
let orders = [];
let orderItems = [];
let fulfillments = [];
let notifications = [];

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
    history: data.history || [],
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
    const pool = pools.find((p) => String(p._id) === String(filter._id) && p.status === filter.status);
    if (!pool || pool.currentParticipants >= pool.maxParticipants) return null;
    pool.currentParticipants += update.$inc?.currentParticipants || 0;
    pool.version += update.$inc?.version || 0;
    return pool;
  });
  jest.spyOn(PoolParticipant, 'findOne').mockImplementation((filter) =>
    queryable(
      participants.find(
        (p) =>
          String(p.poolId) === String(filter.poolId) &&
          (!filter.userId || String(p.userId) === String(filter.userId))
      ) || null
    )
  );
  jest.spyOn(PoolParticipant, 'findById').mockImplementation((id) =>
    queryable(participants.find((p) => String(p._id) === String(id)) || null)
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
    queryable(
      payments.find(
        (p) => !filter.razorpayOrderId || p.razorpayOrderId === filter.razorpayOrderId
      ) || null
    )
  );
  jest.spyOn(Order, 'findOne').mockImplementation((filter) =>
    queryable(orders.find((o) => String(o.poolId) === String(filter.poolId)) || null)
  );
  jest.spyOn(Order, 'create').mockImplementation(async (data) => {
    const doc = makeDoc(orders, data);
    orders.push(doc);
    return doc;
  });
  jest.spyOn(OrderItem, 'create').mockImplementation(async (data) => {
    const doc = makeDoc(orderItems, data);
    orderItems.push(doc);
    return doc;
  });
  jest.spyOn(Fulfillment, 'create').mockImplementation(async (data) => {
    const doc = makeDoc(fulfillments, data);
    fulfillments.push(doc);
    return doc;
  });
  jest.spyOn(Notification, 'create').mockImplementation(async (data) => {
    const doc = makeDoc(notifications, data);
    notifications.push(doc);
    return doc;
  });
  jest.spyOn(AuditLog, 'create').mockImplementation(async (data) => data);
});

let userA;
let userB;
let admin;
let tokenA;
let tokenB;
let adminToken;
let offer;
let prodA;
let prodB;
let pool;
let pA;
let pB;

beforeEach(() => {
  userA = { _id: new mongoose.Types.ObjectId(), name: 'Asha', email: 'asha@example.com', role: 'CUSTOMER', isActive: true };
  userB = { _id: new mongoose.Types.ObjectId(), name: 'Ravi', email: 'ravi@example.com', role: 'CUSTOMER', isActive: true };
  admin = { _id: new mongoose.Types.ObjectId(), name: 'Admin', email: 'admin@example.com', role: 'ADMIN', isActive: true };
  users = [userA, userB, admin];
  tokenA = signAccessToken(userA);
  tokenB = signAccessToken(userB);
  adminToken = signAccessToken(admin);

  offer = makeDoc(offers, {
    title: 'Lenskart 1+1',
    offerType: 'ONE_PLUS_ONE',
    categorySlug: 'eyewear',
    retailer: 'Lenskart',
    discountPercent: 0,
    minParticipants: 2,
    maxParticipants: 2,
    isActive: true,
    verificationStatus: 'VERIFIED',
    validUntil: new Date(Date.now() + 86_400_000),
  });
  offers = [offer];

  prodA = makeDoc(products, {
    title: 'Blue Cut Frame',
    categorySlug: 'eyewear',
    pricePaise: 250000,
    stockQuantity: 10,
    isActive: true,
  });
  prodB = makeDoc(products, {
    title: 'Round Frame',
    categorySlug: 'eyewear',
    pricePaise: 150000,
    stockQuantity: 10,
    isActive: true,
  });
  products = [prodA, prodB];

  pool = makeDoc(pools, {
    title: 'Inorbit Lenskart 1+1',
    shareCode: 'TESTCONF',
    creatorId: userA._id,
    offerId: offer._id,
    categorySlug: 'eyewear',
    retailer: 'Lenskart',
    status: 'OPEN',
    minParticipants: 2,
    maxParticipants: 2,
    currentParticipants: 1,
    expiresAt: new Date(Date.now() + 86_400_000),
  });
  pools = [pool];

  pA = makeDoc(participants, {
    poolId: pool._id,
    userId: userA._id,
    productId: prodA._id,
    quantity: 1,
    originalValuePaise: 250000,
    status: 'JOINED',
    isCreator: true,
  });
  participants = [pA];
  pB = null;
  payments = [];
  orders = [];
  orderItems = [];
  fulfillments = [];
  notifications = [];
});

describe('Split lifecycle notifications', () => {
  test('escapeHtml neutralizes HTML injection characters', () => {
    expect(escapeHtml(`<script>alert("x&y'z")</script>`)).toBe(
      '&lt;script&gt;alert(&quot;x&amp;y&#39;z&quot;)&lt;/script&gt;'
    );
  });

  test('triggers JOIN, FULL, LOCK, CONFIRMED (once), and ORDER_PLACED notifications', async () => {
    // 1. User B joins -> fills pool (PARTICIPANT_JOINED to creator + POOL_FULL to both)
    const joinRes = await request(app)
      .post(`/api/v1/pools/${pool._id}/join`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ productId: String(prodB._id), quantity: 1 });
    expect(joinRes.status).toBe(201);
    pB = participants.find((p) => String(p.userId) === String(userB._id));

    expect(
      notifications.filter((n) => n.type === 'PARTICIPANT_JOINED' && String(n.userId) === String(userA._id))
    ).toHaveLength(1);
    expect(notifications.filter((n) => n.type === 'POOL_FULL')).toHaveLength(2);

    // 2. Creator locks pool -> POOL_LOCKED to both with payment due
    const lockRes = await request(app)
      .post(`/api/v1/pools/${pool._id}/lock`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ paymentDeadlineMinutes: 30 });
    expect(lockRes.status).toBe(200);
    const lockedNotifs = notifications.filter((n) => n.type === 'POOL_LOCKED');
    expect(lockedNotifs).toHaveLength(2);
    expect(lockedNotifs.every((n) => n.message.includes('₹'))).toBe(true);

    // 3. Mark User A already paid, User B verifies final payment -> POOL_CONFIRMED for both
    pA.status = 'PAID';
    const paymentB = makeDoc(payments, {
      poolId: pool._id,
      participantId: pB._id,
      userId: userB._id,
      razorpayOrderId: 'order_conf_123',
      amountPaise: pB.pricingSnapshot.payablePaise,
      currency: 'INR',
      status: 'CREATED',
    });
    payments = [paymentB];

    const sig = crypto
      .createHmac('sha256', TEST_KEY_SECRET)
      .update('order_conf_123|pay_conf_456')
      .digest('hex');

    const verifyRes = await request(app)
      .post('/api/v1/payments/verify')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        razorpayOrderId: 'order_conf_123',
        razorpayPaymentId: 'pay_conf_456',
        razorpaySignature: sig,
      });
    expect(verifyRes.status).toBe(200);
    expect(pool.status).toBe('CONFIRMED');

    const confirmedNotifs = notifications.filter((n) => n.type === 'POOL_CONFIRMED');
    expect(confirmedNotifs).toHaveLength(2);
    expect(confirmedNotifs.map((n) => String(n.userId)).sort()).toEqual(
      [String(userA._id), String(userB._id)].sort()
    );
    expect(confirmedNotifs.every((n) => n.data.ctaPath === '/pools/TESTCONF')).toBe(true);
    expect(confirmedNotifs.every((n) => n.message.includes('₹'))).toBe(true);

    // 4. Replaying verify does NOT emit duplicate POOL_CONFIRMED notifications
    const replayRes = await request(app)
      .post('/api/v1/payments/verify')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        razorpayOrderId: 'order_conf_123',
        razorpayPaymentId: 'pay_conf_456',
        razorpaySignature: sig,
      });
    expect(replayRes.status).toBe(200);
    expect(notifications.filter((n) => n.type === 'POOL_CONFIRMED')).toHaveLength(2);

    // 5. Admin creates master order -> ORDER_PLACED to both
    const orderRes = await request(app)
      .post(`/api/v1/orders/from-pool/${pool._id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(orderRes.status).toBe(201);
    const orderNotifs = notifications.filter((n) => n.type === 'ORDER_PLACED');
    expect(orderNotifs).toHaveLength(2);
    expect(orderNotifs.every((n) => n.data.orderNumber === orderRes.body.data.order.orderNumber)).toBe(true);
  });
});
