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
  Product,
  Order,
  OrderItem,
  Fulfillment,
  AuditLog,
  Notification,
} = await import('../models/index.js');
const { signAccessToken } = await import('../utils/tokens.js');

const app = createApp();

let users = [];
let pools = [];
let participants = [];
let products = [];
let orders = [];
let orderItems = [];
let fulfillments = [];
let events = [];

function queryable(val) {
  return {
    select: () => queryable(val),
    sort: () => queryable(val),
    lean: () => Promise.resolve(val),
    then: (resolve, reject) => Promise.resolve(val).then(resolve, reject),
  };
}

function makeDoc(arr, data) {
  const doc = {
    _id: data._id || new mongoose.Types.ObjectId(),
    createdAt: new Date(),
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

let adminToken;
let moviePool;

beforeAll(() => {
  jest.spyOn(User, 'findById').mockImplementation((id) =>
    queryable(users.find((u) => String(u._id) === String(id)) || null)
  );
  jest.spyOn(User, 'find').mockImplementation((filter = {}) => {
    const ids = filter._id?.$in?.map(String);
    return queryable(users.filter((u) => !ids || ids.includes(String(u._id))));
  });
  jest.spyOn(Notification, 'create').mockImplementation(async (data) => data);
  jest.spyOn(Pool, 'findById').mockImplementation((id) =>
    queryable(pools.find((p) => String(p._id) === String(id)) || null)
  );
  jest.spyOn(Pool, 'deleteOne').mockImplementation(async (filter) => {
    const idx = pools.findIndex((p) => String(p._id) === String(filter._id));
    if (idx !== -1) pools.splice(idx, 1);
    return { deletedCount: idx !== -1 ? 1 : 0 };
  });
  jest.spyOn(PoolParticipant, 'deleteMany').mockImplementation(async (filter) => {
    participants = participants.filter((p) => String(p.poolId) !== String(filter.poolId));
    return { deletedCount: 1 };
  });
  jest.spyOn(PoolEvent, 'deleteMany').mockImplementation(async (filter) => {
    events = events.filter((e) => String(e.poolId) !== String(filter.poolId));
    return { deletedCount: 1 };
  });
  jest.spyOn(PoolMessage, 'deleteMany').mockImplementation(async () => ({ deletedCount: 0 }));
  jest.spyOn(InventoryReservation, 'deleteMany').mockImplementation(async () => ({ deletedCount: 0 }));
  jest.spyOn(PoolParticipant, 'find').mockImplementation((filter) =>
    queryable(participants.filter((p) => String(p.poolId) === String(filter.poolId)))
  );
  jest.spyOn(Product, 'findById').mockImplementation((id) =>
    queryable(products.find((p) => String(p._id) === String(id)) || null)
  );
  jest.spyOn(Order, 'findOne').mockImplementation((filter) =>
    queryable(orders.find((o) => String(o.poolId) === String(filter.poolId)) || null)
  );
  jest.spyOn(Order, 'findById').mockImplementation((id) =>
    queryable(orders.find((o) => String(o._id) === String(id)) || null)
  );
  jest.spyOn(Order, 'create').mockImplementation(async (data) => {
    const doc = makeDoc(orders, data);
    orders.push(doc);
    return doc;
  });
  jest.spyOn(OrderItem, 'find').mockImplementation((filter) =>
    queryable(orderItems.filter((i) => String(i.orderId) === String(filter.orderId)))
  );
  jest.spyOn(OrderItem, 'findById').mockImplementation((id) =>
    queryable(orderItems.find((i) => String(i._id) === String(id)) || null)
  );
  jest.spyOn(OrderItem, 'create').mockImplementation(async (data) => {
    const doc = makeDoc(orderItems, data);
    orderItems.push(doc);
    return doc;
  });
  jest.spyOn(Fulfillment, 'findById').mockImplementation((id) =>
    queryable(fulfillments.find((f) => String(f._id) === String(id)) || null)
  );
  jest.spyOn(Fulfillment, 'create').mockImplementation(async (data) => {
    const doc = makeDoc(fulfillments, data);
    fulfillments.push(doc);
    return doc;
  });
  jest.spyOn(PoolEvent, 'create').mockImplementation(async (data) => {
    const doc = makeDoc(events, data);
    events.push(doc);
    return doc;
  });
  jest.spyOn(AuditLog, 'create').mockImplementation(async (data) => data);
});

beforeEach(() => {
  const admin = { _id: new mongoose.Types.ObjectId(), role: 'ADMIN', isActive: true };
  const cust = { _id: new mongoose.Types.ObjectId(), role: 'CUSTOMER', isActive: true };
  users = [admin, cust];
  adminToken = signAccessToken(admin);

  const movieProduct = makeDoc(products, {
    title: 'IMAX Evening Ticket',
    categorySlug: 'movies',
    movieDetails: {
      cinemaChain: 'PVR',
      theaterName: 'Screen 2',
      showDate: new Date(Date.now() + 86_400_000),
      showTime: '19:30',
    },
  });
  products = [movieProduct];

  moviePool = makeDoc(pools, {
    categorySlug: 'movies',
    retailer: 'PVR Cinemas',
    status: 'CONFIRMED',
    pricingSnapshot: {
      totalOriginalPaise: 70000,
      totalDiscountPaise: 35000,
      poolPayablePaise: 35000,
    },
  });
  pools = [moviePool];

  participants = [
    makeDoc(participants, {
      poolId: moviePool._id,
      userId: cust._id,
      productId: movieProduct._id,
      quantity: 1,
      status: 'CONFIRMED',
      originalValuePaise: 35000,
      pricingSnapshot: { originalValuePaise: 35000, discountPaise: 17500, payablePaise: 17500 },
    }),
  ];
  orders = [];
  orderItems = [];
  fulfillments = [];
  events = [];
});

describe('Phase 8 Centralized Fulfillment & Movie Ticket Issuance', () => {
  test('creates master order from CONFIRMED pool with separate DIGITAL_TICKET fulfillment', async () => {
    const res = await request(app)
      .post(`/api/v1/orders/from-pool/${moviePool._id}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(201);
    expect(res.body.data.order.adapterType).toBe('ADMIN_MANUAL');
    expect(res.body.data.fulfillments[0].mode).toBe('DIGITAL_TICKET');
    expect(res.body.data.fulfillments[0].status).toBe('TICKET_PENDING');
    expect(moviePool.status).toBe('IN_FULFILLMENT');
  });

  test('refuses marking TICKET_ISSUED without verifiedWithRetailer and bookingReference', async () => {
    const orderRes = await request(app)
      .post(`/api/v1/orders/from-pool/${moviePool._id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    const fulId = orderRes.body.data.fulfillments[0]._id;

    // Unverified attempt MUST fail
    const badRes = await request(app)
      .patch(`/api/v1/orders/fulfillments/${fulId}/ticket`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        status: 'TICKET_ISSUED',
        bookingReference: 'PVR12345',
        verifiedWithRetailer: false,
      });
    expect(badRes.status).toBe(400);

    // Verified attempt succeeds and completes master order + pool
    const okRes = await request(app)
      .patch(`/api/v1/orders/fulfillments/${fulId}/ticket`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        status: 'TICKET_ISSUED',
        bookingReference: 'PVR12345',
        seatNumbers: ['G10'],
        verifiedWithRetailer: true,
      });
    expect(okRes.status).toBe(200);
    expect(okRes.body.data.fulfillment.status).toBe('TICKET_ISSUED');
    expect(orders[0].status).toBe('FULFILLED');
    expect(moviePool.status).toBe('COMPLETED');
    // Completed split is automatically removed from active pools while order remains preserved
    expect(pools).toHaveLength(0);
    expect(orders).toHaveLength(1);
  });
});
