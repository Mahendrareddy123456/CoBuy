import crypto from 'node:crypto';
import { beforeAll, beforeEach, describe, expect, jest, test } from '@jest/globals';
import mongoose from 'mongoose';
import request from 'supertest';

const TEST_WEBHOOK_SECRET = crypto.randomBytes(16).toString('hex');
process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = crypto.randomBytes(32).toString('hex');
process.env.JWT_REFRESH_SECRET = crypto.randomBytes(32).toString('hex');
process.env.RAZORPAY_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;

const { createApp } = await import('../app.js');
const { calculateRefundBreakdown } = await import('../services/cancellation.service.js');
const {
  User,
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
let pools = [];
let participants = [];
let reservations = [];
let orders = [];
let orderItems = [];
let fulfillments = [];
let payments = [];
let refunds = [];
let cancellations = [];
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

function makeDoc(arr, data) {
  return {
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
}

function signWebhook(bodyStr) {
  return crypto.createHmac('sha256', TEST_WEBHOOK_SECRET).update(bodyStr).digest('hex');
}

let custA;
let custB;
let admin;
let tokA;
let tokB;
let tokAdmin;

beforeAll(() => {
  jest.spyOn(User, 'findById').mockImplementation((id) =>
    queryable(users.find((u) => String(u._id) === String(id)) || null)
  );
  jest.spyOn(User, 'find').mockImplementation((filter = {}) => {
    const ids = filter._id?.$in?.map(String);
    return queryable(users.filter((u) => !ids || ids.includes(String(u._id))));
  });
  jest.spyOn(Pool, 'findById').mockImplementation((id) =>
    queryable(pools.find((p) => String(p._id) === String(id)) || null)
  );
  jest.spyOn(PoolParticipant, 'findById').mockImplementation((id) =>
    queryable(participants.find((p) => String(p._id) === String(id)) || null)
  );
  jest.spyOn(PoolParticipant, 'findOne').mockImplementation((filter = {}) =>
    queryable(
      participants.find(
        (p) =>
          (!filter.poolId || String(p.poolId) === String(filter.poolId)) &&
          (!filter.userId || String(p.userId) === String(filter.userId))
      ) || null
    )
  );
  jest.spyOn(PoolParticipant, 'find').mockImplementation((filter = {}) =>
    queryable(participants.filter((p) => String(p.poolId) === String(filter.poolId)))
  );
  jest.spyOn(PoolEvent, 'create').mockImplementation(async (d) => d);
  jest.spyOn(InventoryReservation, 'updateMany').mockImplementation(async (filter) => {
    reservations.forEach((r) => {
      if (String(r.poolId) === String(filter.poolId) && r.status === 'RESERVED') {
        r.status = 'RELEASED';
      }
    });
    return { modifiedCount: 1 };
  });
  jest.spyOn(Order, 'findById').mockImplementation((id) =>
    queryable(orders.find((o) => String(o._id) === String(id)) || null)
  );
  jest.spyOn(OrderItem, 'findById').mockImplementation((id) =>
    queryable(orderItems.find((i) => String(i._id) === String(id)) || null)
  );
  jest.spyOn(OrderItem, 'find').mockImplementation((filter = {}) =>
    queryable(orderItems.filter((i) => String(i.orderId) === String(filter.orderId)))
  );
  jest.spyOn(Fulfillment, 'findOne').mockImplementation((filter = {}) =>
    queryable(fulfillments.find((f) => String(f.orderItemId) === String(filter.orderItemId)) || null)
  );
  jest.spyOn(Payment, 'findById').mockImplementation((id) =>
    queryable(payments.find((p) => String(p._id) === String(id)) || null)
  );
  jest.spyOn(Payment, 'findOne').mockImplementation((filter = {}) =>
    queryable(
      payments.find((p) => {
        if (filter.poolId && String(p.poolId) !== String(filter.poolId)) return false;
        if (filter.participantId && String(p.participantId) !== String(filter.participantId)) return false;
        if (filter.razorpayOrderId && p.razorpayOrderId !== filter.razorpayOrderId) return false;
        if (filter.status?.$in && !filter.status.$in.includes(p.status)) return false;
        return true;
      }) || null
    )
  );
  jest.spyOn(Payment, 'find').mockImplementation((filter = {}) => {
    const pIds = filter.participantId?.$in?.map(String);
    return queryable(
      payments.filter((p) => {
        if (pIds && !pIds.includes(String(p.participantId))) return false;
        if (filter.status?.$in && !filter.status.$in.includes(p.status)) return false;
        return true;
      })
    );
  });
  jest.spyOn(Payment, 'updateMany').mockImplementation(async (filter, update) => {
    payments.forEach((p) => {
      if (String(p.poolId) === String(filter.poolId) && filter.status?.$in?.includes(p.status)) {
        Object.assign(p, update.$set);
      }
    });
    return { modifiedCount: 1 };
  });
  jest.spyOn(Refund, 'findById').mockImplementation((id) =>
    queryable(refunds.find((r) => String(r._id) === String(id)) || null)
  );
  jest.spyOn(Refund, 'findOne').mockImplementation((filter = {}) =>
    queryable(
      refunds.find((r) => {
        if (filter.razorpayRefundId && r.razorpayRefundId !== filter.razorpayRefundId) return false;
        if (filter.orderItemId && String(r.orderItemId) !== String(filter.orderItemId)) return false;
        if (filter.cancellationRequestId && String(r.cancellationRequestId) !== String(filter.cancellationRequestId)) return false;
        if (filter.status?.$in && !filter.status.$in.includes(r.status)) return false;
        return true;
      }) || null
    )
  );
  jest.spyOn(Refund, 'find').mockImplementation((filter = {}) =>
    queryable(
      refunds.filter((r) => {
        if (filter.paymentId?.$in && !filter.paymentId.$in.map(String).includes(String(r.paymentId))) return false;
        if (filter.paymentId && !filter.paymentId.$in && String(r.paymentId) !== String(filter.paymentId)) return false;
        if (filter._id?.$in && !filter._id.$in.map(String).includes(String(r._id))) return false;
        if (filter.status?.$in && !filter.status.$in.includes(r.status)) return false;
        return true;
      })
    )
  );
  jest.spyOn(Refund, 'create').mockImplementation(async (d) => {
    const doc = makeDoc(refunds, d);
    refunds.push(doc);
    return doc;
  });
  jest.spyOn(CancellationRequest, 'findById').mockImplementation((id) =>
    queryable(cancellations.find((c) => String(c._id) === String(id)) || null)
  );
  jest.spyOn(CancellationRequest, 'findOne').mockImplementation((filter = {}) =>
    queryable(
      cancellations.find((c) => {
        if (filter.idempotencyKey && c.idempotencyKey !== filter.idempotencyKey) return false;
        if (filter.targetType && c.targetType !== filter.targetType) return false;
        if (filter.targetId && String(c.targetId) !== String(filter.targetId)) return false;
        if (filter.requestedBy && String(c.requestedBy) !== String(filter.requestedBy)) return false;
        if (filter.status && c.status !== filter.status) return false;
        return true;
      }) || null
    )
  );
  jest.spyOn(CancellationRequest, 'find').mockImplementation((filter = {}) =>
    queryable(
      cancellations.filter((c) => {
        if (filter.requestedBy && String(c.requestedBy) !== String(filter.requestedBy)) return false;
        if (filter.status && c.status !== filter.status) return false;
        if (filter.targetType && c.targetType !== filter.targetType) return false;
        return true;
      })
    )
  );
  jest.spyOn(CancellationRequest, 'create').mockImplementation(async (d) => {
    const doc = makeDoc(cancellations, d);
    cancellations.push(doc);
    return doc;
  });
  jest.spyOn(Notification, 'create').mockImplementation(async (d) => {
    notifications.push(d);
    return d;
  });
  jest.spyOn(AuditLog, 'create').mockImplementation(async (d) => {
    auditLogs.push(d);
    return d;
  });
});

beforeEach(() => {
  custA = { _id: new mongoose.Types.ObjectId(), name: 'Asha', email: 'a@test.com', role: 'CUSTOMER', isActive: true };
  custB = { _id: new mongoose.Types.ObjectId(), name: 'Ravi', email: 'b@test.com', role: 'CUSTOMER', isActive: true };
  admin = { _id: new mongoose.Types.ObjectId(), name: 'Admin', email: 'adm@test.com', role: 'ADMIN', isActive: true };
  users = [custA, custB, admin];
  tokA = signAccessToken(custA);
  tokB = signAccessToken(custB);
  tokAdmin = signAccessToken(admin);

  pools = [];
  participants = [];
  reservations = [];
  orders = [];
  orderItems = [];
  fulfillments = [];
  payments = [];
  refunds = [];
  cancellations = [];
  notifications = [];
  auditLogs = [];
});

describe('CoBuy Complete Cancellation & Refund System', () => {
  test('calculates integer-paise refunds with non-refundable platform fee and remaining cap', () => {
    const breakdown = calculateRefundBreakdown({
      paidPaise: 250000,
      alreadyRefundedPaise: 50000,
      pricingSnapshot: { platformFeePaise: 4900, discountPaise: 50000 },
      isAdminOrPlatformFault: false,
    });
    expect(breakdown.remainingCapturedPaise).toBe(200000);
    expect(breakdown.nonRefundableFeePaise).toBe(4900);
    expect(breakdown.refundablePaise).toBe(195100);
  });

  test('enforces auth, ownership, OPEN release, LOCKED block, and duplicate cancel prevention on pools', async () => {
    const pool = makeDoc(pools, {
      title: 'Eyewear 1+1',
      retailer: 'Lenskart',
      creatorId: custA._id,
      status: 'OPEN',
    });
    pools.push(pool);
    participants.push(makeDoc(participants, { poolId: pool._id, userId: custA._id, isCreator: true, status: 'JOINED' }));
    reservations.push({ _id: new mongoose.Types.ObjectId(), poolId: pool._id, status: 'RESERVED' });

    // Unauthenticated & non-owner blocked
    expect((await request(app).post(`/api/v1/pools/${pool._id}/cancel`)).status).toBe(401);
    expect(
      (await request(app).post(`/api/v1/pools/${pool._id}/cancel`).set('Authorization', `Bearer ${tokB}`)).status
    ).toBe(403);

    // LOCKED blocks ordinary customer
    pool.status = 'LOCKED';
    expect(
      (await request(app).post(`/api/v1/pools/${pool._id}/cancel`).set('Authorization', `Bearer ${tokA}`)).status
    ).toBe(409);

    // OPEN succeeds & releases inventory reservation
    pool.status = 'OPEN';
    const okRes = await request(app)
      .post(`/api/v1/pools/${pool._id}/cancel`)
      .set('Authorization', `Bearer ${tokA}`)
      .send({ reasonCode: 'CHANGED_MIND', reason: 'Found a later slot' });
    expect(okRes.status).toBe(200);
    expect(pool.status).toBe('CANCELLED');
    expect(reservations[0].status).toBe('RELEASED');

    // Duplicate cancel blocked
    expect(
      (await request(app).post(`/api/v1/pools/${pool._id}/cancel`).set('Authorization', `Bearer ${tokA}`)).status
    ).toBe(409);
  });

  test('paid split creates manual review CancellationRequest (202) and deduplicates repeats', async () => {
    const pool = makeDoc(pools, { title: 'Paid Pool', retailer: 'Zara', creatorId: custA._id, status: 'CONFIRMED' });
    pools.push(pool);
    const pA = makeDoc(participants, { poolId: pool._id, userId: custA._id, isCreator: true, status: 'CONFIRMED' });
    participants.push(pA);
    payments.push(
      makeDoc(payments, {
        poolId: pool._id,
        participantId: pA._id,
        userId: custA._id,
        amountPaise: 200000,
        status: 'CAPTURED',
        currency: 'INR',
      })
    );

    const first = await request(app)
      .post(`/api/v1/pools/${pool._id}/cancel`)
      .set('Authorization', `Bearer ${tokA}`)
      .send({ reasonCode: 'CHANGED_MIND', reason: 'Need to cancel paid split' });
    expect(first.status).toBe(202);
    expect(cancellations).toHaveLength(1);
    expect(cancellations[0].status).toBe('PENDING_REVIEW');
    expect(pool.status).toBe('CONFIRMED'); // Never auto-cancelled

    const replay = await request(app)
      .post(`/api/v1/pools/${pool._id}/cancel`)
      .set('Authorization', `Bearer ${tokA}`)
      .send({ reasonCode: 'CHANGED_MIND', reason: 'Need to cancel paid split' });
    expect(replay.status).toBe(200);
    expect(replay.body.idempotentReplay).toBe(true);
    expect(cancellations).toHaveLength(1);
  });

  test('blocks SHIPPED/DELIVERED items, supports full order cancel, and requires retailer verification for TICKET_ISSUED', async () => {
    const pool = makeDoc(pools, { title: 'Order Pool', retailer: 'PVR', creatorId: custA._id, status: 'IN_FULFILLMENT' });
    pools.push(pool);
    const pA = makeDoc(participants, { poolId: pool._id, userId: custA._id, isCreator: true, status: 'CONFIRMED' });
    participants.push(pA);
    const payA = makeDoc(payments, {
      poolId: pool._id,
      participantId: pA._id,
      userId: custA._id,
      amountPaise: 300000,
      status: 'CAPTURED',
      currency: 'INR',
    });
    payments.push(payA);

    const order = makeDoc(orders, { orderNumber: 'CB-TEST1', poolId: pool._id, status: 'PENDING_ADMIN_FULFILLMENT' });
    orders.push(order);

    const item1 = makeDoc(orderItems, {
      orderId: order._id,
      poolId: pool._id,
      participantId: pA._id,
      userId: custA._id,
      titleSnapshot: 'Frame A',
      fulfillmentMode: 'SHIPPING',
      fulfillmentStatus: 'PENDING',
      payablePaise: 150000,
    });
    const item2 = makeDoc(orderItems, {
      orderId: order._id,
      poolId: pool._id,
      participantId: pA._id,
      userId: custA._id,
      titleSnapshot: 'Frame B',
      fulfillmentMode: 'SHIPPING',
      fulfillmentStatus: 'SHIPPED',
      payablePaise: 150000,
    });
    orderItems.push(item1, item2);
    fulfillments.push(
      makeDoc(fulfillments, { orderId: order._id, orderItemId: item1._id, status: 'PENDING' }),
      makeDoc(fulfillments, { orderId: order._id, orderItemId: item2._id, status: 'SHIPPED' })
    );

    // SHIPPED item blocked
    expect(
      (await request(app).patch(`/api/v1/orders/items/${item2._id}/cancel`).set('Authorization', `Bearer ${tokA}`).send({ reason: 'Changed mind' })).status
    ).toBe(409);

    // Full order cancel blocked while item2 is SHIPPED
    expect(
      (await request(app).post(`/api/v1/orders/${order._id}/cancel`).set('Authorization', `Bearer ${tokA}`).send({ reason: 'Cancel all' })).status
    ).toBe(409);

    // DELIVERED item blocked with USE_RETURN_POLICY
    item2.fulfillmentStatus = 'DELIVERED';
    const deliveredRes = await request(app)
      .patch(`/api/v1/orders/items/${item2._id}/cancel`)
      .set('Authorization', `Bearer ${tokA}`)
      .send({ reason: 'Delivered already' });
    expect(deliveredRes.status).toBe(409);
    expect(deliveredRes.body.error.code).toBe('USE_RETURN_POLICY');

    // Movie ticket issued -> requires manual review under cinema policy
    item2.fulfillmentMode = 'DIGITAL_TICKET';
    item2.fulfillmentStatus = 'TICKET_ISSUED';
    const ticketRes = await request(app)
      .patch(`/api/v1/orders/items/${item2._id}/cancel`)
      .set('Authorization', `Bearer ${tokA}`)
      .send({ reasonCode: 'SCHEDULE_CONFLICT', reason: 'Cannot attend show' });
    expect(ticketRes.status).toBe(202);
    const reqId = ticketRes.body.data.cancellationRequest._id;

    // Admin CANNOT approve without retailer/cinema verification
    const unverifiedApprove = await request(app)
      .patch(`/api/v1/admin/cancellations/${reqId}/review`)
      .set('Authorization', `Bearer ${tokAdmin}`)
      .send({ action: 'APPROVE' });
    expect(unverifiedApprove.status).toBe(400);

    // Admin approves with cinema verification -> creates REQUESTED refund (not COMPLETED!)
    const verifiedApprove = await request(app)
      .patch(`/api/v1/admin/cancellations/${reqId}/review`)
      .set('Authorization', `Bearer ${tokAdmin}`)
      .send({
        action: 'APPROVE',
        retailerCancellationVerified: true,
        retailerCancellationRef: 'PVR-CNL-99',
        reviewNote: 'Verified with theater',
      });
    expect(verifiedApprove.status).toBe(200);
    expect(verifiedApprove.body.data.refund.status).toBe('REQUESTED');
    expect(verifiedApprove.body.data.refund.amountPaise).toBe(150000);

    // Eligible full-order cancel cancels remaining item1
    const fullRes = await request(app)
      .post(`/api/v1/orders/${order._id}/cancel`)
      .set('Authorization', `Bearer ${tokA}`)
      .send({ reasonCode: 'CHANGED_MIND', reason: 'Cancel remaining item' });
    expect(fullRes.status).toBe(200);
    expect(order.status).toBe('CANCELLED');
    expect(refunds).toHaveLength(2);
  });

  test('reconciles Razorpay refund webhooks idempotently, rejects tampered amounts, and handles failure/sequential partial refunds', async () => {
    const pay = makeDoc(payments, {
      poolId: new mongoose.Types.ObjectId(),
      participantId: new mongoose.Types.ObjectId(),
      userId: custA._id,
      razorpayOrderId: 'order_rf_1',
      razorpayPaymentId: 'pay_rf_1',
      amountPaise: 200000,
      currency: 'INR',
      status: 'CAPTURED',
    });
    payments.push(pay);

    const rf1 = makeDoc(refunds, {
      paymentId: pay._id,
      poolId: pay.poolId,
      userId: custA._id,
      razorpayRefundId: 'rfnd_1',
      amountPaise: 100000,
      status: 'PROCESSING',
      reason: 'Part 1',
    });
    const rf2 = makeDoc(refunds, {
      paymentId: pay._id,
      poolId: pay.poolId,
      userId: custA._id,
      razorpayRefundId: 'rfnd_2',
      amountPaise: 100000,
      status: 'PROCESSING',
      reason: 'Part 2',
    });
    refunds.push(rf1, rf2);

    // Tampered amount rejected
    const badBody = JSON.stringify({
      event: 'refund.processed',
      payload: { refund: { entity: { id: 'rfnd_1', amount: 999999 } } },
    });
    const badRes = await request(app)
      .post('/api/v1/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', signWebhook(badBody))
      .send(badBody);
    expect(badRes.status).toBe(400);

    // First partial refund processed -> PARTIALLY_REFUNDED
    const body1 = JSON.stringify({
      event: 'refund.processed',
      payload: { refund: { entity: { id: 'rfnd_1', amount: 100000 } } },
    });
    expect(
      (await request(app).post('/api/v1/payments/webhook').set('Content-Type', 'application/json').set('x-razorpay-signature', signWebhook(body1)).send(body1)).status
    ).toBe(200);
    expect(rf1.status).toBe('COMPLETED');
    expect(pay.status).toBe('PARTIALLY_REFUNDED');

    // Duplicate webhook replay is idempotent (no duplicate notifications)
    const notifCountBefore = notifications.length;
    expect(
      (await request(app).post('/api/v1/payments/webhook').set('Content-Type', 'application/json').set('x-razorpay-signature', signWebhook(body1)).send(body1)).status
    ).toBe(200);
    expect(notifications.length).toBe(notifCountBefore);

    // Second refund fails first, then succeeds -> payment becomes REFUNDED
    const failBody = JSON.stringify({
      event: 'refund.failed',
      payload: { refund: { entity: { id: 'rfnd_2', error_description: 'Bank timeout' } } },
    });
    expect(
      (await request(app).post('/api/v1/payments/webhook').set('Content-Type', 'application/json').set('x-razorpay-signature', signWebhook(failBody)).send(failBody)).status
    ).toBe(200);
    expect(rf2.status).toBe('FAILED');

    const body2 = JSON.stringify({
      event: 'refund.processed',
      payload: { refund: { entity: { id: 'rfnd_2', amount: 100000 } } },
    });
    expect(
      (await request(app).post('/api/v1/payments/webhook').set('Content-Type', 'application/json').set('x-razorpay-signature', signWebhook(body2)).send(body2)).status
    ).toBe(200);
    expect(rf2.status).toBe('COMPLETED');
    expect(pay.status).toBe('REFUNDED');
  });
});
