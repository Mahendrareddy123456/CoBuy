import mongoose from 'mongoose';
import {
  formatINR,
  PARTICIPANT_STATUSES,
  PAYMENT_STATUSES,
  POOL_STATUSES,
  REFUND_STATUSES,
  USER_ROLES,
} from '@cobuy/shared';
import {
  Payment,
  Pool,
  PoolEvent,
  PoolParticipant,
  Refund,
} from '../../models/index.js';
import { env } from '../../config/env.js';
import { ApiError } from '../../utils/ApiError.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { recordAuditLog } from '../../services/audit.service.js';
import { buildPoolPath, notifyUsers } from '../../services/notification.service.js';
import {
  getRazorpayClient,
  verifyPaymentSignature,
  verifyWebhookSignature,
} from '../../services/razorpay.service.js';
import { emitToPool, SOCKET_EVENTS } from '../../sockets/index.js';
import {
  createPaymentOrderSchema,
  processRefundSchema,
  requestRefundSchema,
  verifyPaymentSchema,
} from './payment.validators.js';

function parseOrThrow(schema, payload) {
  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    throw ApiError.badRequest(
      'Validation failed',
      parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      'VALIDATION_ERROR'
    );
  }
  return parsed.data;
}

async function tryConfirmPoolIfAllPaid(poolId, actorId = null) {
  const pool = await Pool.findById(poolId);
  if (!pool || pool.status !== POOL_STATUSES.AWAITING_PAYMENT) {
    return pool;
  }
  const activeParticipants = await PoolParticipant.find({ poolId: pool._id });
  const payable = activeParticipants.filter(
    (p) => !['CANCELLED', 'REFUNDED', 'EXPIRED'].includes(p.status)
  );
  if (payable.length === 0) return pool;

  const allPaid = payable.every((p) =>
    [PARTICIPANT_STATUSES.PAID, PARTICIPANT_STATUSES.CONFIRMED].includes(p.status)
  );
  if (!allPaid) return pool;

  const now = new Date();
  pool.status = POOL_STATUSES.CONFIRMED;
  pool.confirmedAt = now;
  await pool.save();

  for (const participant of payable) {
    participant.status = PARTICIPANT_STATUSES.CONFIRMED;
    await participant.save();
  }

  await PoolEvent.create({
    poolId: pool._id,
    eventType: 'POOL_CONFIRMED',
    actorId,
    fromStatus: POOL_STATUSES.AWAITING_PAYMENT,
    toStatus: POOL_STATUSES.CONFIRMED,
    metadata: { confirmedAt: now },
  });

  emitToPool(String(pool._id), SOCKET_EVENTS.POOL_CONFIRMED, {
    poolId: String(pool._id),
    status: POOL_STATUSES.CONFIRMED,
    confirmedAt: now,
  });

  const participantByUser = new Map(payable.map((p) => [String(p.userId), p]));
  await notifyUsers({
    userIds: payable.map((p) => p.userId),
    type: 'POOL_CONFIRMED',
    title: `Split confirmed: ${pool.title}`,
    message: `All participants have paid for ${pool.title} (${pool.retailer}). Your split is confirmed and ready for fulfillment.`,
    ctaLabel: 'View Confirmed Split',
    ctaPath: buildPoolPath(pool),
    data: { poolId: String(pool._id), shareCode: pool.shareCode || '' },
    getPersonalization: (user) => {
      const p = participantByUser.get(String(user._id));
      const payablePaise = p?.pricingSnapshot?.payablePaise;
      const savingsPaise = p?.pricingSnapshot?.savingsPaise;
      const details = [
        { label: 'Retailer', value: pool.retailer },
        ...(pool.shareCode ? [{ label: 'Share Code', value: pool.shareCode }] : []),
        ...(Number.isSafeInteger(payablePaise)
          ? [{ label: 'Your Paid Share', value: formatINR(payablePaise) }]
          : []),
        ...(Number.isSafeInteger(savingsPaise) && savingsPaise > 0
          ? [{ label: 'Estimated Savings', value: formatINR(savingsPaise) }]
          : []),
      ];
      return {
        message: Number.isSafeInteger(payablePaise)
          ? `All participants have paid for ${pool.title} (${pool.retailer}). Your share of ${formatINR(
              payablePaise
            )} is confirmed and ready for fulfillment.`
          : `All participants have paid for ${pool.title} (${pool.retailer}). Your split is confirmed and ready for fulfillment.`,
        details,
      };
    },
  });

  return pool;
}

/**
 * Creates a Razorpay test-mode payment order for the signed-in participant's
 * SERVER-LOCKED pricingSnapshot.payablePaise (never trusts client amounts).
 */
export const createPaymentOrder = asyncHandler(async (req, res) => {
  const data = parseOrThrow(createPaymentOrderSchema, req.body);

  const pool = await Pool.findById(data.poolId);
  if (!pool) {
    throw ApiError.notFound('Pool not found', 'POOL_NOT_FOUND');
  }
  if (pool.status !== POOL_STATUSES.AWAITING_PAYMENT) {
    throw ApiError.conflict(
      `Pool is not accepting payments (status: ${pool.status})`,
      'POOL_NOT_PAYABLE'
    );
  }
  if (pool.paymentDeadlineAt && new Date(pool.paymentDeadlineAt).getTime() <= Date.now()) {
    throw ApiError.conflict('Payment deadline has passed', 'PAYMENT_DEADLINE_EXPIRED');
  }

  const participant = await PoolParticipant.findOne({ poolId: pool._id, userId: req.user._id });
  if (!participant || !participant.pricingSnapshot) {
    throw ApiError.forbidden('You do not have a locked payment share in this pool');
  }
  if ([PARTICIPANT_STATUSES.PAID, PARTICIPANT_STATUSES.CONFIRMED].includes(participant.status)) {
    throw ApiError.conflict('Your contribution is already paid', 'DUPLICATE_PAYMENT');
  }

  const amountPaise = participant.pricingSnapshot.payablePaise;
  if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
    throw ApiError.badRequest('Invalid locked payable amount', null, 'INVALID_AMOUNT');
  }

  const idempotencyKey = `${pool._id}:${participant._id}`;
  const existing = await Payment.findOne({ idempotencyKey });
  if (existing) {
    if (existing.status === PAYMENT_STATUSES.CAPTURED) {
      throw ApiError.conflict('Contribution already captured', 'DUPLICATE_PAYMENT');
    }
    if (existing.status === PAYMENT_STATUSES.CREATED) {
      return res.status(200).json({
        success: true,
        data: {
          payment: existing,
          razorpayKeyId: env.RAZORPAY_KEY_ID,
        },
        idempotentReplay: true,
      });
    }
  }

  const rzp = getRazorpayClient();
  if (!rzp) {
    return res.status(503).json({
      success: false,
      error: {
        code: 'RAZORPAY_NOT_CONFIGURED',
        message: 'Configure RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET (test mode) in server/.env.',
      },
    });
  }

  const order = await rzp.orders.create({
    amount: amountPaise,
    currency: 'INR',
    receipt: `cb_${String(participant._id).slice(-12)}`,
    notes: {
      poolId: String(pool._id),
      participantId: String(participant._id),
      userId: String(req.user._id),
    },
  });

  const payment = await Payment.create({
    poolId: pool._id,
    participantId: participant._id,
    userId: req.user._id,
    provider: 'RAZORPAY',
    razorpayOrderId: order.id,
    idempotencyKey,
    amountPaise,
    currency: 'INR',
    status: PAYMENT_STATUSES.CREATED,
  });

  return res.status(201).json({
    success: true,
    data: {
      payment,
      razorpayKeyId: env.RAZORPAY_KEY_ID,
    },
  });
});

/**
 * Verifies Razorpay Checkout signature server-side and marks contribution PAID.
 */
export const verifyPayment = asyncHandler(async (req, res) => {
  const data = parseOrThrow(verifyPaymentSchema, req.body);

  const payment = await Payment.findOne({ razorpayOrderId: data.razorpayOrderId });
  if (!payment) {
    throw ApiError.notFound('Payment order not found', 'PAYMENT_NOT_FOUND');
  }
  if (String(payment.userId) !== String(req.user._id)) {
    throw ApiError.forbidden('You cannot verify another user payment');
  }
  if (payment.status === PAYMENT_STATUSES.CAPTURED) {
    return res.status(200).json({
      success: true,
      data: { payment },
      idempotentReplay: true,
    });
  }

  const valid = verifyPaymentSignature({
    razorpayOrderId: data.razorpayOrderId,
    razorpayPaymentId: data.razorpayPaymentId,
    razorpaySignature: data.razorpaySignature,
  });

  if (!valid) {
    payment.status = PAYMENT_STATUSES.FAILED;
    payment.failureReason = 'SIGNATURE_VERIFICATION_FAILED';
    await payment.save();

    emitToPool(String(payment.poolId), SOCKET_EVENTS.PAYMENT_FAILED, {
      poolId: String(payment.poolId),
      userId: String(payment.userId),
    });

    await recordAuditLog({
      req,
      actorId: req.user._id,
      actorRole: req.user.role,
      action: 'PAYMENT_SIGNATURE_FAILED',
      entityType: 'Payment',
      entityId: payment._id,
    });

    throw ApiError.badRequest('Invalid payment signature', null, 'INVALID_SIGNATURE');
  }

  payment.razorpayPaymentId = data.razorpayPaymentId;
  payment.signatureVerified = true;
  payment.status = PAYMENT_STATUSES.CAPTURED;
  await payment.save();

  const participant = await PoolParticipant.findById(payment.participantId);
  if (participant) {
    participant.status = PARTICIPANT_STATUSES.PAID;
    participant.paymentId = payment._id;
    await participant.save();
  }

  emitToPool(String(payment.poolId), SOCKET_EVENTS.PAYMENT_COMPLETED, {
    poolId: String(payment.poolId),
    participantId: String(payment.participantId),
    amountPaise: payment.amountPaise,
  });

  const pool = await tryConfirmPoolIfAllPaid(payment.poolId, req.user._id);

  await recordAuditLog({
    req,
    actorId: req.user._id,
    actorRole: req.user.role,
    action: 'PAYMENT_VERIFIED',
    entityType: 'Payment',
    entityId: payment._id,
    afterState: { status: payment.status, amountPaise: payment.amountPaise },
  });

  res.status(200).json({
    success: true,
    data: { payment, pool },
  });
});

/**
 * Razorpay webhook handler verifying X-Razorpay-Signature against raw request bytes.
 */
export const handleWebhook = asyncHandler(async (req, res) => {
  const signature = req.headers['x-razorpay-signature'];
  const valid = verifyWebhookSignature({
    rawBody: req.rawBody,
    signature,
  });

  if (!valid) {
    throw ApiError.badRequest('Invalid webhook signature', null, 'INVALID_WEBHOOK_SIGNATURE');
  }

  const event = req.body?.event;
  const entity = req.body?.payload?.payment?.entity;

  if (entity?.order_id) {
    const payment = await Payment.findOne({ razorpayOrderId: entity.order_id });
    if (payment) {
      if (event === 'payment.captured') {
        if (payment.status !== PAYMENT_STATUSES.CAPTURED) {
          // Verify webhook captured amount and currency match the server-locked payment order
          const webhookAmount = entity.amount !== undefined ? Number(entity.amount) : null;
          const webhookCurrency = entity.currency ? String(entity.currency).toUpperCase() : payment.currency;
          if (
            webhookAmount !== null &&
            (!Number.isSafeInteger(webhookAmount) ||
              webhookAmount !== payment.amountPaise ||
              webhookCurrency !== payment.currency)
          ) {
            await recordAuditLog({
              req,
              actorId: payment.userId,
              action: 'PAYMENT_WEBHOOK_AMOUNT_MISMATCH',
              entityType: 'Payment',
              entityId: payment._id,
              metadata: {
                expectedPaise: payment.amountPaise,
                receivedAmount: entity.amount,
                receivedCurrency: webhookCurrency,
              },
            });
            throw ApiError.badRequest(
              'Webhook payment amount or currency mismatch',
              null,
              'WEBHOOK_AMOUNT_MISMATCH'
            );
          }

          payment.razorpayPaymentId = entity.id || payment.razorpayPaymentId;
          payment.status = PAYMENT_STATUSES.CAPTURED;
          payment.webhookVerified = true;
          await payment.save();

          const participant = await PoolParticipant.findById(payment.participantId);
          if (participant && participant.status === PARTICIPANT_STATUSES.PAYMENT_PENDING) {
            participant.status = PARTICIPANT_STATUSES.PAID;
            participant.paymentId = payment._id;
            await participant.save();
          }

          await tryConfirmPoolIfAllPaid(payment.poolId);
        }
      } else if (event === 'payment.failed') {
        if (payment.status !== PAYMENT_STATUSES.CAPTURED) {
          payment.status = PAYMENT_STATUSES.FAILED;
          payment.failureReason = entity.error_description || 'WEBHOOK_PAYMENT_FAILED';
          payment.webhookVerified = true;
          await payment.save();
        }
      }
    }
  }

  res.status(200).json({ success: true, received: true });
});

export const listMyPayments = asyncHandler(async (req, res) => {
  const payments = await Payment.find({ userId: req.user._id }).sort({ createdAt: -1 }).lean();
  const refunds = await Refund.find({ userId: req.user._id }).sort({ createdAt: -1 }).lean();
  res.status(200).json({
    success: true,
    data: { payments, refunds },
  });
});

export const requestRefund = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    throw ApiError.badRequest('Invalid payment id', null, 'INVALID_ID');
  }
  const data = parseOrThrow(requestRefundSchema, req.body);

  const payment = await Payment.findById(id);
  if (!payment) {
    throw ApiError.notFound('Payment not found', 'PAYMENT_NOT_FOUND');
  }
  const isAdmin = [USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN].includes(req.user.role);
  if (!isAdmin && String(payment.userId) !== String(req.user._id)) {
    throw ApiError.forbidden('You cannot request a refund for this payment');
  }
  if (![PAYMENT_STATUSES.CAPTURED, PAYMENT_STATUSES.PARTIALLY_REFUNDED].includes(payment.status)) {
    throw ApiError.conflict('Only captured payments can be refunded', 'NOT_REFUNDABLE');
  }

  const existingRefunds = await Refund.find({
    paymentId: payment._id,
    status: { $in: [REFUND_STATUSES.REQUESTED, REFUND_STATUSES.APPROVED, REFUND_STATUSES.PROCESSING, REFUND_STATUSES.COMPLETED] },
  }).lean();

  const alreadyClaimed = existingRefunds.reduce((sum, r) => sum + r.amountPaise, 0);
  const remainingPaise = payment.amountPaise - alreadyClaimed;
  const requestedPaise = data.amountPaise ?? remainingPaise;

  if (requestedPaise <= 0 || requestedPaise > remainingPaise) {
    throw ApiError.badRequest(
      `Refund amount exceeds refundable balance (${remainingPaise} paise)`,
      null,
      'INVALID_REFUND_AMOUNT'
    );
  }

  const refund = await Refund.create({
    paymentId: payment._id,
    poolId: payment.poolId,
    userId: payment.userId,
    amountPaise: requestedPaise,
    reason: data.reason,
    status: REFUND_STATUSES.REQUESTED,
  });

  await recordAuditLog({
    req,
    actorId: req.user._id,
    actorRole: req.user.role,
    action: 'REFUND_REQUESTED',
    entityType: 'Refund',
    entityId: refund._id,
    afterState: { amountPaise: requestedPaise, status: refund.status },
  });

  res.status(201).json({
    success: true,
    data: { refund },
  });
});

export const processRefund = asyncHandler(async (req, res) => {
  const { refundId } = req.params;
  if (!mongoose.isValidObjectId(refundId)) {
    throw ApiError.badRequest('Invalid refund id', null, 'INVALID_ID');
  }
  const data = parseOrThrow(processRefundSchema, req.body);

  const refund = await Refund.findById(refundId);
  if (!refund) {
    throw ApiError.notFound('Refund not found', 'REFUND_NOT_FOUND');
  }
  if (refund.status !== REFUND_STATUSES.REQUESTED) {
    throw ApiError.conflict(`Refund is already ${refund.status}`, 'REFUND_ALREADY_PROCESSED');
  }

  if (data.action === 'REJECT') {
    refund.status = REFUND_STATUSES.REJECTED;
    refund.processedBy = req.user._id;
    refund.processedAt = new Date();
    await refund.save();

    await recordAuditLog({
      req,
      actorId: req.user._id,
      actorRole: req.user.role,
      action: 'REFUND_REJECTED',
      entityType: 'Refund',
      entityId: refund._id,
      metadata: { note: data.note },
    });

    return res.status(200).json({ success: true, data: { refund } });
  }

  const payment = await Payment.findById(refund.paymentId);
  if (!payment) {
    throw ApiError.notFound('Associated payment not found', 'PAYMENT_NOT_FOUND');
  }

  const rzp = getRazorpayClient();
  if (!rzp) {
    return res.status(503).json({
      success: false,
      error: {
        code: 'RAZORPAY_NOT_CONFIGURED',
        message: 'Configure Razorpay credentials to execute refunds.',
      },
    });
  }

  const rzpRefund = await rzp.payments.refund(payment.razorpayPaymentId, {
    amount: refund.amountPaise,
    notes: { refundId: String(refund._id), reason: refund.reason },
  });

  refund.razorpayRefundId = rzpRefund.id;
  refund.status = REFUND_STATUSES.COMPLETED;
  refund.processedBy = req.user._id;
  refund.processedAt = new Date();
  await refund.save();

  // Compute cumulative completed refunds so sequential partial refunds transition to REFUNDED.
  const completedRefunds = await Refund.find({
    paymentId: payment._id,
    status: { $in: [REFUND_STATUSES.COMPLETED] },
  }).lean();
  const totalRefundedPaise = completedRefunds.reduce((sum, r) => sum + r.amountPaise, 0);

  payment.status =
    totalRefundedPaise >= payment.amountPaise
      ? PAYMENT_STATUSES.REFUNDED
      : PAYMENT_STATUSES.PARTIALLY_REFUNDED;
  await payment.save();

  await recordAuditLog({
    req,
    actorId: req.user._id,
    actorRole: req.user.role,
    action: 'REFUND_COMPLETED',
    entityType: 'Refund',
    entityId: refund._id,
    afterState: { status: refund.status, razorpayRefundId: refund.razorpayRefundId },
  });

  return res.status(200).json({ success: true, data: { refund, payment } });
});

export const reconcilePayments = asyncHandler(async (req, res) => {
  const cutoff = new Date(Date.now() - 15 * 60_000);
  const stale = await Payment.find({
    status: { $in: [PAYMENT_STATUSES.CREATED, PAYMENT_STATUSES.AUTHORIZED] },
    createdAt: { $lt: cutoff },
  });

  const now = new Date();
  for (const payment of stale) {
    payment.reconciledAt = now;
    await payment.save();
  }

  await recordAuditLog({
    req,
    actorId: req.user._id,
    actorRole: req.user.role,
    action: 'PAYMENTS_RECONCILED',
    entityType: 'Payment',
    metadata: { inspectedCount: stale.length },
  });

  res.status(200).json({
    success: true,
    data: { inspectedCount: stale.length, reconciledAt: now },
  });
});
