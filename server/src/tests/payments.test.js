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
const { User, Pool, PoolParticipant, PoolEvent, Payment, Refund, AuditLog, Notification } =
  await import('../models/index.js');
const { signAccessToken } = await import('../utils/tokens.js');

const app = createApp();

let users = [];
let pools = [];
let participants = [];
let payments = [];
let refunds = [];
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
let tokenA;
let pool;
let pA;
let pB;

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
  jest.spyOn(PoolParticipant, 'findOne').mockImplementation((filter) =>
    queryable(
      participants.find(
        (p) =>
          String(p.poolId) === String(filter.poolId) && String(p.userId) === String(filter.userId)
      ) || null
    )
  );
  jest.spyOn(PoolParticipant, 'findById').mockImplementation((id) =>
    queryable(participants.find((p) => String(p._id) === String(id)) || null)
  );
  jest.spyOn(PoolParticipant, 'find').mockImplementation((filter) =>
    queryable(participants.filter((p) => String(p.poolId) === String(filter.poolId)))
  );
  jest.spyOn(Payment, 'findOne').mockImplementation((filter) =>
    queryable(
      payments.find(
        (p) =>
          (!filter.razorpayOrderId || p.razorpayOrderId === filter.razorpayOrderId) &&
          (!filter.idempotencyKey || p.idempotencyKey === filter.idempotencyKey)
      ) || null
    )
  );
  jest.spyOn(Payment, 'findById').mockImplementation((id) =>
    queryable(payments.find((p) => String(p._id) === String(id)) || null)
  );
  jest.spyOn(Refund, 'find').mockImplementation((filter) =>
    queryable(
      refunds.filter((r) => {
        if (filter.paymentId && String(r.paymentId) !== String(filter.paymentId)) return false;
        if (filter.status?.$in && !filter.status.$in.includes(r.status)) return false;
        return true;
      })
    )
  );
  jest.spyOn(Refund, 'create').mockImplementation(async (data) => {
    const doc = makeDoc(refunds, data);
    refunds.push(doc);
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
  userA = { _id: new mongoose.Types.ObjectId(), role: 'CUSTOMER', isActive: true };
  userB = { _id: new mongoose.Types.ObjectId(), role: 'CUSTOMER', isActive: true };
  users = [userA, userB];
  tokenA = signAccessToken(userA);

  pool = makeDoc(pools, {
    status: 'AWAITING_PAYMENT',
    paymentDeadlineAt: new Date(Date.now() + 60_000),
  });
  pools = [pool];

  pA = makeDoc(participants, {
    poolId: pool._id,
    userId: userA._id,
    status: 'PAYMENT_PENDING',
    pricingSnapshot: { payablePaise: 156250 },
  });
  pB = makeDoc(participants, {
    poolId: pool._id,
    userId: userB._id,
    status: 'PAID',
    pricingSnapshot: { payablePaise: 93750 },
  });
  participants = [pA, pB];
  payments = [];
  refunds = [];
  events = [];
});

describe('Phase 7 Payment Security, Webhooks & Refunds', () => {
  test('rejects tampered Razorpay signature and marks payment FAILED', async () => {
    const pay = makeDoc(payments, {
      poolId: pool._id,
      participantId: pA._id,
      userId: userA._id,
      razorpayOrderId: 'order_test_123',
      idempotencyKey: `${pool._id}:${pA._id}`,
      amountPaise: 156250,
      status: 'CREATED',
    });
    payments.push(pay);

    const badRes = await request(app)
      .post('/api/v1/payments/verify')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        razorpayOrderId: 'order_test_123',
        razorpayPaymentId: 'pay_test_999',
        razorpaySignature: '0'.repeat(64),
      });

    expect(badRes.status).toBe(400);
    expect(badRes.body.error.code).toBe('INVALID_SIGNATURE');
    expect(pay.status).toBe('FAILED');
  });

  test('verifies valid HMAC signature, captures payment, and auto-confirms pool when all paid', async () => {
    const orderId = 'order_test_ok';
    const paymentId = 'pay_test_ok';
    const signature = crypto
      .createHmac('sha256', TEST_KEY_SECRET)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

    const pay = makeDoc(payments, {
      poolId: pool._id,
      participantId: pA._id,
      userId: userA._id,
      razorpayOrderId: orderId,
      idempotencyKey: `${pool._id}:${pA._id}`,
      amountPaise: 156250,
      status: 'CREATED',
    });
    payments.push(pay);

    const res = await request(app)
      .post('/api/v1/payments/verify')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
        razorpaySignature: signature,
      });

    expect(res.status).toBe(200);
    expect(pay.status).toBe('CAPTURED');
    expect(pay.signatureVerified).toBe(true);
    expect(pool.status).toBe('CONFIRMED');
    expect(pA.status).toBe('CONFIRMED');
    expect(pB.status).toBe('CONFIRMED');
  });

  test('verifies raw-body Razorpay webhook signature and rejects forged webhooks', async () => {
    const pay = makeDoc(payments, {
      poolId: pool._id,
      participantId: pA._id,
      userId: userA._id,
      razorpayOrderId: 'order_wh_1',
      idempotencyKey: `${pool._id}:${pA._id}`,
      amountPaise: 156250,
      status: 'CREATED',
    });
    payments.push(pay);

    const payload = JSON.stringify({
      event: 'payment.captured',
      payload: { payment: { entity: { id: 'pay_wh_1', order_id: 'order_wh_1' } } },
    });

    const forged = await request(app)
      .post('/api/v1/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', 'bad_sig')
      .send(payload);
    expect(forged.status).toBe(400);

    const validSig = crypto
      .createHmac('sha256', TEST_WEBHOOK_SECRET)
      .update(payload)
      .digest('hex');

    const ok = await request(app)
      .post('/api/v1/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', validSig)
      .send(payload);
    expect(ok.status).toBe(200);
    expect(pay.status).toBe('CAPTURED');
    expect(pay.webhookVerified).toBe(true);
    expect(pool.status).toBe('CONFIRMED');
  });

  test('prevents refund requests exceeding captured balance', async () => {
    const pay = makeDoc(payments, {
      poolId: pool._id,
      participantId: pA._id,
      userId: userA._id,
      razorpayOrderId: 'order_ref_1',
      idempotencyKey: `${pool._id}:${pA._id}`,
      amountPaise: 100000,
      status: 'CAPTURED',
    });
    payments.push(pay);

    const overRefund = await request(app)
      .post(`/api/v1/payments/${pay._id}/refunds`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ amountPaise: 150000, reason: 'Too much' });
    expect(overRefund.status).toBe(400);

    const validRefund = await request(app)
      .post(`/api/v1/payments/${pay._id}/refunds`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ amountPaise: 50000, reason: 'Partial cancellation' });
    expect(validRefund.status).toBe(201);
    expect(validRefund.body.data.refund.status).toBe('REQUESTED');
  });
});
