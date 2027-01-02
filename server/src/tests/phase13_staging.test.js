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
  Order,
  OrderItem,
  Fulfillment,
  Payment,
  Refund,
  CancellationRequest,
  Notification,
  AuditLog,
} = await import('../models/index.js');
const { signAccessToken } = await import('../utils/tokens.js');

const app = createApp();

let users = [];
let categories = [];
let offers = [];
let products = [];
let pools = [];
let participants = [];
let reservations = [];
let orders = [];
let orderItems = [];
let fulfillments = [];
let payments = [];
let refunds = [];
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
  jest.spyOn(Notification, 'create').mockImplementation(async (data) => data);
  jest.spyOn(CancellationRequest, 'findOne').mockImplementation(() => queryable(null));
  jest.spyOn(CancellationRequest, 'create').mockImplementation(async (data) => ({
    _id: new mongoose.Types.ObjectId(),
    ...data,
  }));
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
  jest.spyOn(Pool, 'create').mockImplementation(async (data) => {
    const doc = makeDoc(pools, data);
    pools.push(doc);
    return doc;
  });
  jest.spyOn(PoolParticipant, 'findById').mockImplementation((id) =>
    queryable(participants.find((p) => String(p._id) === String(id)) || null)
  );
  jest.spyOn(PoolParticipant, 'create').mockImplementation(async (data) => {
    const doc = makeDoc(participants, data);
    participants.push(doc);
    return doc;
  });
  jest.spyOn(PoolEvent, 'create').mockImplementation(async (data) => data);

  jest.spyOn(InventoryReservation, 'updateMany').mockImplementation(async (filter, update) => {
    let count = 0;
    for (const r of reservations) {
      if (
        String(r.productId) === String(filter.productId) &&
        r.status === filter.status &&
        filter.expiresAt?.$lte &&
        r.expiresAt <= filter.expiresAt.$lte
      ) {
        Object.assign(r, update.$set || {});
        count += 1;
      }
    }
    return { modifiedCount: count };
  });
  jest.spyOn(InventoryReservation, 'find').mockImplementation((filter) => {
    const matched = reservations.filter(
      (r) =>
        String(r.productId) === String(filter.productId) &&
        r.status === filter.status &&
        (!filter.expiresAt?.$gt || r.expiresAt > filter.expiresAt.$gt)
    );
    return queryable(matched);
  });
  jest.spyOn(InventoryReservation, 'create').mockImplementation(async (data) => {
    const doc = makeDoc(reservations, data);
    reservations.push(doc);
    return doc;
  });

  jest.spyOn(Order, 'findById').mockImplementation((id) =>
    queryable(orders.find((o) => String(o._id) === String(id)) || null)
  );
  jest.spyOn(OrderItem, 'findById').mockImplementation((id) =>
    queryable(orderItems.find((i) => String(i._id) === String(id)) || null)
  );
  jest.spyOn(OrderItem, 'find').mockImplementation((filter) =>
    queryable(orderItems.filter((i) => String(i.orderId) === String(filter.orderId)))
  );
  jest.spyOn(Fulfillment, 'findOne').mockImplementation((filter) =>
    queryable(fulfillments.find((f) => String(f.orderItemId) === String(filter.orderItemId)) || null)
  );
  jest.spyOn(Payment, 'findOne').mockImplementation((filter) =>
    queryable(
      payments.find(
        (p) =>
          String(p.participantId) === String(filter.participantId) &&
          (!filter.status?.$in || filter.status.$in.includes(p.status))
      ) || null
    )
  );
  jest.spyOn(Refund, 'findOne').mockImplementation((filter) =>
    queryable(
      refunds.find(
        (r) =>
          String(r.orderItemId) === String(filter.orderItemId) &&
          (!filter.status?.$in || filter.status.$in.includes(r.status))
      ) || null
    )
  );
  jest.spyOn(Refund, 'find').mockImplementation((filter) =>
    queryable(
      refunds.filter(
        (r) =>
          String(r.paymentId) === String(filter.paymentId) &&
          (!filter.status?.$in || filter.status.$in.includes(r.status))
      )
    )
  );
  jest.spyOn(Refund, 'create').mockImplementation(async (data) => {
    const doc = makeDoc(refunds, data);
    refunds.push(doc);
    return doc;
  });
  jest.spyOn(AuditLog, 'create').mockImplementation(async (data) => {
    auditLogs.push(data);
    return data;
  });
});

beforeEach(() => {
  users = [];
  categories = [];
  offers = [];
  products = [];
  pools = [];
  participants = [];
  reservations = [];
  orders = [];
  orderItems = [];
  fulfillments = [];
  payments = [];
  refunds = [];
  auditLogs = [];
});

describe('Phase 13 Inventory Reservation Concurrency & Partial Item Cancellation', () => {
  test('blocks over-reservation across movie pools while auto-expiring stale holds', async () => {
    const u1 = { _id: new mongoose.Types.ObjectId(), role: 'CUSTOMER', isActive: true };
    users = [u1];
    categories = [makeDoc(categories, { slug: 'movies', isActive: true })];

    const movieOffer = makeDoc(offers, {
      offerType: 'BOGO',
      categorySlug: 'movies',
      retailer: 'PVR',
      verificationStatus: 'VERIFIED',
      isActive: true,
      minParticipants: 2,
      maxParticipants: 4,
      validUntil: new Date(Date.now() + 86_400_000),
    });
    offers = [movieOffer];

    const limitedMovie = makeDoc(products, {
      title: 'Limited Seat Show',
      categorySlug: 'movies',
      pricePaise: 30000,
      stockQuantity: 2,
      isActive: true,
      movieDetails: { bookingExpiresAt: new Date(Date.now() + 86_400_000) },
    });
    products = [limitedMovie];

    // Active hold consumes all 2 seats
    const activeHold = makeDoc(reservations, {
      productId: limitedMovie._id,
      quantity: 2,
      status: 'RESERVED',
      expiresAt: new Date(Date.now() + 3600_000),
    });
    reservations = [activeHold];

    const blocked = await request(app)
      .post('/api/v1/pools')
      .set('Authorization', `Bearer ${signAccessToken(u1)}`)
      .send({
        title: 'Should Fail Overbooked',
        offerId: String(movieOffer._id),
        productId: String(limitedMovie._id),
        quantity: 1,
        minParticipants: 2,
        maxParticipants: 2,
        expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      });
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('INSUFFICIENT_STOCK');

    // Expire that hold -> now booking succeeds!
    activeHold.expiresAt = new Date(Date.now() - 1000);
    const allowed = await request(app)
      .post('/api/v1/pools')
      .set('Authorization', `Bearer ${signAccessToken(u1)}`)
      .send({
        title: 'Now Available',
        offerId: String(movieOffer._id),
        productId: String(limitedMovie._id),
        quantity: 1,
        minParticipants: 2,
        maxParticipants: 2,
        expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      });
    expect(allowed.status).toBe(201);
    expect(activeHold.status).toBe('EXPIRED');
  });

  test('supports participant-specific partial cancellation with deduplicated refund and audit log', async () => {
    const owner = { _id: new mongoose.Types.ObjectId(), role: 'CUSTOMER', isActive: true };
    const other = { _id: new mongoose.Types.ObjectId(), role: 'CUSTOMER', isActive: true };
    users = [owner, other];

    const order = makeDoc(orders, { status: 'PENDING_ADMIN_FULFILLMENT' });
    orders = [order];

    const p1 = makeDoc(participants, { userId: owner._id, status: 'CONFIRMED' });
    const p2 = makeDoc(participants, { userId: other._id, status: 'CONFIRMED' });
    participants = [p1, p2];

    const item1 = makeDoc(orderItems, {
      orderId: order._id,
      poolId: new mongoose.Types.ObjectId(),
      participantId: p1._id,
      userId: owner._id,
      fulfillmentStatus: 'PENDING',
      payablePaise: 125000,
    });
    const item2 = makeDoc(orderItems, {
      orderId: order._id,
      poolId: item1.poolId,
      participantId: p2._id,
      userId: other._id,
      fulfillmentStatus: 'PENDING',
      payablePaise: 125000,
    });
    orderItems = [item1, item2];

    const ful1 = makeDoc(fulfillments, { orderItemId: item1._id, status: 'PENDING', history: [] });
    fulfillments = [ful1];

    payments = [
      makeDoc(payments, {
        participantId: p1._id,
        userId: owner._id,
        amountPaise: 125000,
        status: 'CAPTURED',
      }),
    ];

    // Non-owner blocked
    const forbidden = await request(app)
      .patch(`/api/v1/orders/items/${item1._id}/cancel`)
      .set('Authorization', `Bearer ${signAccessToken(other)}`)
      .send({ reason: 'Trying to cancel another user item' });
    expect(forbidden.status).toBe(403);

    // Owner cancels item1 -> PARTIALLY_CANCELLED + Refund REQUESTED + AuditLog
    const cancelRes = await request(app)
      .patch(`/api/v1/orders/items/${item1._id}/cancel`)
      .set('Authorization', `Bearer ${signAccessToken(owner)}`)
      .send({ reason: 'Changed my mind' });
    expect(cancelRes.status).toBe(200);
    expect(item1.fulfillmentStatus).toBe('CANCELLED');
    expect(ful1.status).toBe('CANCELLED');
    expect(p1.status).toBe('CANCELLED');
    expect(order.status).toBe('PARTIALLY_CANCELLED');
    expect(cancelRes.body.data.refund.amountPaise).toBe(125000);
    expect(auditLogs.some((l) => l.action === 'ORDER_ITEM_CANCELLED')).toBe(true);

    // Duplicate cancel blocked
    const dupRes = await request(app)
      .patch(`/api/v1/orders/items/${item1._id}/cancel`)
      .set('Authorization', `Bearer ${signAccessToken(owner)}`)
      .send({ reason: 'Cancel again' });
    expect(dupRes.status).toBe(409);
    expect(refunds).toHaveLength(1);
  });

  test('blocks cancellation after item is already SHIPPED or TICKET_ISSUED', async () => {
    const owner = { _id: new mongoose.Types.ObjectId(), role: 'CUSTOMER', isActive: true };
    users = [owner];

    const shippedItem = makeDoc(orderItems, {
      orderId: new mongoose.Types.ObjectId(),
      userId: owner._id,
      fulfillmentStatus: 'SHIPPED',
      payablePaise: 50000,
    });
    orderItems = [shippedItem];

    const res = await request(app)
      .patch(`/api/v1/orders/items/${shippedItem._id}/cancel`)
      .set('Authorization', `Bearer ${signAccessToken(owner)}`)
      .send({ reason: 'Too late' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ITEM_SHIPPED_NOT_CANCELLABLE');
  });
});
