import crypto from 'node:crypto';
import mongoose from 'mongoose';
import {
  CANCELLATION_STATUSES,
  CANCELLATION_TARGET_TYPES,
  CATEGORY_SLUGS,
  FULFILLMENT_MODES,
  FULFILLMENT_STATUSES,
  ORDER_STATUSES,
  PARTICIPANT_STATUSES,
  PAYMENT_STATUSES,
  POOL_STATUSES,
  REFUND_STATUSES,
  USER_ROLES,
} from '@cobuy/shared';
import {
  CancellationRequest,
  Fulfillment,
  Order,
  OrderItem,
  Payment,
  Pool,
  PoolEvent,
  PoolParticipant,
  Product,
  Refund,
} from '../../models/index.js';
import { ApiError } from '../../utils/ApiError.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { runInTransaction, withSession } from '../../utils/transaction.js';
import { recordAuditLog } from '../../services/audit.service.js';
import { notifyUsers } from '../../services/notification.service.js';
import { removePoolCascade } from '../../services/poolCleanup.service.js';
import {
  ACTIVE_REFUND_STATUSES,
  evaluateOrderCancellationEligibility,
  evaluateOrderItemCancellationEligibility,
} from '../../services/cancellation.service.js';
import { emitToPool, SOCKET_EVENTS } from '../../sockets/index.js';
import {
  cancelOrderItemSchema,
  cancelOrderSchema,
  retailerConfirmationSchema,
  updateShippingSchema,
  updateTicketSchema,
} from './order.validators.js';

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

function fulfillmentModeForCategory(categorySlug) {
  if (categorySlug === CATEGORY_SLUGS.MOVIES) return FULFILLMENT_MODES.DIGITAL_TICKET;
  return FULFILLMENT_MODES.SHIPPING;
}

async function tryCompleteMasterOrder(orderId, { req = null } = {}) {
  const order = await Order.findById(orderId);
  if (!order) return;
  const items = await OrderItem.find({ orderId: order._id });
  const active = items.filter((i) => i.fulfillmentStatus !== FULFILLMENT_STATUSES.CANCELLED);
  if (active.length === 0) return;

  const doneStatuses = [FULFILLMENT_STATUSES.DELIVERED, FULFILLMENT_STATUSES.TICKET_ISSUED];
  const allDone = active.every((i) => doneStatuses.includes(i.fulfillmentStatus));
  const someDone = active.some((i) => doneStatuses.includes(i.fulfillmentStatus));

  if (allDone) {
    order.status = ORDER_STATUSES.FULFILLED;
    await order.save();
    const pool = await Pool.findById(order.poolId);
    if (pool && pool.status === POOL_STATUSES.IN_FULFILLMENT) {
      pool.status = POOL_STATUSES.COMPLETED;
      await pool.save();
      // Completed splits are automatically removed from active pools while preserving Order/Payment history.
      await removePoolCascade({
        pool,
        req,
        actorId: req?.user?._id || null,
        actorRole: req?.user?.role || 'SYSTEM',
        action: 'COMPLETED_POOL_AUTO_REMOVED',
        metadata: {
          orderId: String(order._id),
          orderNumber: order.orderNumber,
        },
      });
    }
  } else if (someDone && order.status !== ORDER_STATUSES.PARTIALLY_FULFILLED) {
    order.status = ORDER_STATUSES.PARTIALLY_FULFILLED;
    await order.save();
  }
}

/**
 * Generates a centralized master Order + individual OrderItems + Fulfillment records
 * from a CONFIRMED pool. Uses ADMIN_MANUAL adapter by default for MVP.
 */
export const createOrderFromPool = asyncHandler(async (req, res) => {
  const { poolId } = req.params;
  if (!mongoose.isValidObjectId(poolId)) {
    throw ApiError.badRequest('Invalid pool id', null, 'INVALID_ID');
  }

  const pool = await Pool.findById(poolId);
  if (!pool) {
    throw ApiError.notFound('Pool not found', 'POOL_NOT_FOUND');
  }
  if (pool.status !== POOL_STATUSES.CONFIRMED) {
    throw ApiError.conflict(
      `Only CONFIRMED pools can generate master orders (current: ${pool.status})`,
      'POOL_NOT_CONFIRMED'
    );
  }

  const existingOrder = await Order.findOne({ poolId: pool._id });
  if (existingOrder) {
    throw ApiError.conflict('Master order already exists for this pool', 'ORDER_EXISTS');
  }

  const participants = await PoolParticipant.find({ poolId: pool._id });
  const confirmedParticipants = participants.filter(
    (p) => !['CANCELLED', 'REFUNDED', 'EXPIRED'].includes(p.status)
  );
  if (confirmedParticipants.length === 0) {
    throw ApiError.conflict('No eligible participants to fulfill', 'NO_PARTICIPANTS');
  }

  const snap = pool.pricingSnapshot || {};
  const orderNumber = `CB-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

  const order = await Order.create({
    orderNumber,
    poolId: pool._id,
    retailer: pool.retailer,
    status: ORDER_STATUSES.PENDING_ADMIN_FULFILLMENT,
    totalOriginalPaise: snap.totalOriginalPaise ?? pool.estimatedOriginalTotalPaise ?? 0,
    totalDiscountPaise: snap.totalDiscountPaise ?? pool.estimatedSavingsPaise ?? 0,
    totalTaxPaise: snap.taxPaise ?? 0,
    totalShippingPaise: snap.shippingPaise ?? 0,
    totalPlatformFeePaise: snap.platformFeePaise ?? 0,
    totalPayablePaise: snap.poolPayablePaise ?? 0,
    managedByAdminId: req.user._id,
    adapterType: 'ADMIN_MANUAL',
  });

  const createdItems = [];
  const createdFulfillments = [];

  for (const participant of confirmedParticipants) {
    const product = await Product.findById(participant.productId);
    const mode = fulfillmentModeForCategory(pool.categorySlug);
    const initialFulfillmentStatus =
      mode === FULFILLMENT_MODES.DIGITAL_TICKET
        ? FULFILLMENT_STATUSES.TICKET_PENDING
        : FULFILLMENT_STATUSES.PENDING;

    const item = await OrderItem.create({
      orderId: order._id,
      poolId: pool._id,
      participantId: participant._id,
      userId: participant.userId,
      productId: participant.productId,
      categorySlug: pool.categorySlug,
      titleSnapshot: product?.title || 'Pool Item',
      variantSnapshot: participant.selectedVariant || {},
      quantity: participant.quantity || 1,
      fulfillmentMode: mode,
      fulfillmentStatus: initialFulfillmentStatus,
      originalValuePaise: participant.pricingSnapshot?.originalValuePaise ?? participant.originalValuePaise,
      discountPaise: participant.pricingSnapshot?.discountPaise ?? 0,
      payablePaise: participant.pricingSnapshot?.payablePaise ?? participant.originalValuePaise,
    });
    createdItems.push(item);

    const fulfillment = await Fulfillment.create({
      orderId: order._id,
      orderItemId: item._id,
      userId: participant.userId,
      mode,
      status: initialFulfillmentStatus,
      ticket:
        mode === FULFILLMENT_MODES.DIGITAL_TICKET && product?.movieDetails
          ? {
              cinemaName: product.movieDetails.cinemaChain || '',
              theaterName: product.movieDetails.theaterName || '',
              showDate: product.movieDetails.showDate || null,
              showTime: product.movieDetails.showTime || '',
              verifiedWithRetailer: false,
            }
          : {},
      history: [{ status: initialFulfillmentStatus, note: 'Created from confirmed pool', updatedBy: req.user._id, at: new Date() }],
    });
    createdFulfillments.push(fulfillment);
  }

  pool.status = POOL_STATUSES.IN_FULFILLMENT;
  await pool.save();

  await PoolEvent.create({
    poolId: pool._id,
    eventType: 'ORDER_PLACED',
    actorId: req.user._id,
    fromStatus: POOL_STATUSES.CONFIRMED,
    toStatus: POOL_STATUSES.IN_FULFILLMENT,
    metadata: { orderId: String(order._id), orderNumber },
  });

  await recordAuditLog({
    req,
    actorId: req.user._id,
    actorRole: req.user.role,
    action: 'MASTER_ORDER_CREATED',
    entityType: 'Order',
    entityId: order._id,
    afterState: { orderNumber, itemCount: createdItems.length },
  });

  emitToPool(String(pool._id), SOCKET_EVENTS.ORDER_PLACED, {
    poolId: String(pool._id),
    orderNumber,
    status: order.status,
  });

  await notifyUsers({
    userIds: confirmedParticipants.map((p) => p.userId),
    type: 'ORDER_PLACED',
    title: `Order created: ${orderNumber}`,
    message: `Your confirmed split "${pool.title}" has moved to fulfillment under order ${orderNumber}.`,
    ctaLabel: 'Track Order',
    ctaPath: '/orders',
    details: [
      { label: 'Order Number', value: orderNumber },
      { label: 'Retailer', value: pool.retailer },
      { label: 'Status', value: order.status },
    ],
    data: { orderId: String(order._id), orderNumber, poolId: String(pool._id) },
  });

  res.status(201).json({
    success: true,
    data: { order, items: createdItems, fulfillments: createdFulfillments },
  });
});

export const listAdminOrders = asyncHandler(async (_req, res) => {
  const orders = await Order.find({}).sort({ createdAt: -1 }).lean();
  res.status(200).json({
    success: true,
    data: { orders },
  });
});

export const listMyOrders = asyncHandler(async (req, res) => {
  const items = await OrderItem.find({ userId: req.user._id }).sort({ createdAt: -1 }).lean();
  const fulfillments = await Fulfillment.find({ userId: req.user._id }).sort({ createdAt: -1 }).lean();
  res.status(200).json({
    success: true,
    data: { items, fulfillments },
  });
});

export const getOrderDetail = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    throw ApiError.badRequest('Invalid order id', null, 'INVALID_ID');
  }
  const order = await Order.findById(id).lean();
  if (!order) {
    throw ApiError.notFound('Order not found', 'ORDER_NOT_FOUND');
  }

  const items = await OrderItem.find({ orderId: order._id }).lean();
  const isAdmin = [USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN].includes(req.user.role);
  const ownsItem = items.some((i) => String(i.userId) === String(req.user._id));
  if (!isAdmin && !ownsItem) {
    throw ApiError.forbidden('You do not have access to this order');
  }

  const fulfillments = await Fulfillment.find({ orderId: order._id }).lean();
  res.status(200).json({
    success: true,
    data: { order, items, fulfillments },
  });
});

export const recordRetailerConfirmation = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    throw ApiError.badRequest('Invalid order id', null, 'INVALID_ID');
  }
  const data = parseOrThrow(retailerConfirmationSchema, req.body);

  const order = await Order.findById(id);
  if (!order) {
    throw ApiError.notFound('Order not found', 'ORDER_NOT_FOUND');
  }

  order.externalRetailerOrderRef = data.externalRetailerOrderRef;
  order.retailerConfirmedAt = new Date();
  order.status = ORDER_STATUSES.RETAILER_CONFIRMED;
  if (data.notes) order.notes = data.notes;
  await order.save();

  await recordAuditLog({
    req,
    actorId: req.user._id,
    actorRole: req.user.role,
    action: 'ORDER_RETAILER_CONFIRMED',
    entityType: 'Order',
    entityId: order._id,
    afterState: {
      externalRetailerOrderRef: order.externalRetailerOrderRef,
      status: order.status,
    },
  });

  res.status(200).json({
    success: true,
    data: { order },
  });
});

export const updateShippingFulfillment = asyncHandler(async (req, res) => {
  const { fulfillmentId } = req.params;
  if (!mongoose.isValidObjectId(fulfillmentId)) {
    throw ApiError.badRequest('Invalid fulfillment id', null, 'INVALID_ID');
  }
  const data = parseOrThrow(updateShippingSchema, req.body);

  const fulfillment = await Fulfillment.findById(fulfillmentId);
  if (!fulfillment) {
    throw ApiError.notFound('Fulfillment record not found', 'FULFILLMENT_NOT_FOUND');
  }
  if (fulfillment.mode === FULFILLMENT_MODES.DIGITAL_TICKET) {
    throw ApiError.badRequest(
      'Use the ticket issuance endpoint for digital movie tickets',
      null,
      'WRONG_FULFILLMENT_MODE'
    );
  }

  fulfillment.status = data.status;
  fulfillment.shipping = {
    ...(fulfillment.shipping || {}),
    carrier: data.carrier || fulfillment.shipping?.carrier || '',
    trackingNumber: data.trackingNumber || fulfillment.shipping?.trackingNumber || '',
    trackingUrl: data.trackingUrl || fulfillment.shipping?.trackingUrl || '',
    shippedAt:
      data.status === FULFILLMENT_STATUSES.SHIPPED
        ? new Date()
        : fulfillment.shipping?.shippedAt || null,
    deliveredAt:
      data.status === FULFILLMENT_STATUSES.DELIVERED
        ? new Date()
        : fulfillment.shipping?.deliveredAt || null,
  };
  fulfillment.history.push({ status: data.status, note: data.note, updatedBy: req.user._id, at: new Date() });
  await fulfillment.save();

  const item = await OrderItem.findById(fulfillment.orderItemId);
  if (item) {
    item.fulfillmentStatus = data.status;
    await item.save();
    emitToPool(String(item.poolId), SOCKET_EVENTS.DELIVERY_UPDATED, {
      orderItemId: String(item._id),
      status: data.status,
      trackingNumber: fulfillment.shipping.trackingNumber,
    });
  }

  await tryCompleteMasterOrder(fulfillment.orderId, { req });

  res.status(200).json({
    success: true,
    data: { fulfillment },
  });
});

export const updateTicketFulfillment = asyncHandler(async (req, res) => {
  const { fulfillmentId } = req.params;
  if (!mongoose.isValidObjectId(fulfillmentId)) {
    throw ApiError.badRequest('Invalid fulfillment id', null, 'INVALID_ID');
  }
  const data = parseOrThrow(updateTicketSchema, req.body);

  const fulfillment = await Fulfillment.findById(fulfillmentId);
  if (!fulfillment) {
    throw ApiError.notFound('Fulfillment record not found', 'FULFILLMENT_NOT_FOUND');
  }
  if (fulfillment.mode !== FULFILLMENT_MODES.DIGITAL_TICKET) {
    throw ApiError.badRequest(
      'Use the shipping endpoint for physical products',
      null,
      'WRONG_FULFILLMENT_MODE'
    );
  }

  fulfillment.status = data.status;
  fulfillment.ticket = {
    ...(fulfillment.ticket || {}),
    bookingReference: data.bookingReference || fulfillment.ticket?.bookingReference || '',
    cinemaName: data.cinemaName || fulfillment.ticket?.cinemaName || '',
    theaterName: data.theaterName || fulfillment.ticket?.theaterName || '',
    showDate: data.showDate || fulfillment.ticket?.showDate || null,
    showTime: data.showTime || fulfillment.ticket?.showTime || '',
    seatNumbers: data.seatNumbers.length > 0 ? data.seatNumbers : fulfillment.ticket?.seatNumbers || [],
    verifiedWithRetailer: data.verifiedWithRetailer,
    issuedAt:
      data.status === FULFILLMENT_STATUSES.TICKET_ISSUED
        ? new Date()
        : fulfillment.ticket?.issuedAt || null,
  };
  fulfillment.history.push({ status: data.status, note: data.note, updatedBy: req.user._id, at: new Date() });
  await fulfillment.save();

  const item = await OrderItem.findById(fulfillment.orderItemId);
  if (item) {
    item.fulfillmentStatus = data.status;
    await item.save();
    if (data.status === FULFILLMENT_STATUSES.TICKET_ISSUED) {
      emitToPool(String(item.poolId), SOCKET_EVENTS.TICKET_ISSUED, {
        orderItemId: String(item._id),
        bookingReference: fulfillment.ticket.bookingReference,
      });
    }
  }

  await tryCompleteMasterOrder(fulfillment.orderId, { req });

  res.status(200).json({
    success: true,
    data: { fulfillment },
  });
});

/**
 * Returns customer's cancellation history enriched with linked refund statuses.
 */
export const listMyCancellations = asyncHandler(async (req, res) => {
  const requests = await CancellationRequest.find({ requestedBy: req.user._id })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();

  const refundIds = requests.map((r) => r.refundId).filter(Boolean);
  const refunds =
    refundIds.length > 0 && typeof Refund.find === 'function'
      ? await Refund.find({ _id: { $in: refundIds } }).lean()
      : [];
  const refundMap = new Map((refunds || []).map((r) => [String(r._id), r]));

  const cancellations = requests.map((reqDoc) => ({
    ...reqDoc,
    refund: reqDoc.refundId ? refundMap.get(String(reqDoc.refundId)) || null : null,
  }));

  res.status(200).json({ success: true, data: { cancellations } });
});

export const getOrderItemCancellationEligibility = asyncHandler(async (req, res) => {
  const { itemId } = req.params;
  if (!mongoose.isValidObjectId(itemId)) {
    throw ApiError.badRequest('Invalid order item id', null, 'INVALID_ID');
  }

  const item = await OrderItem.findById(itemId).lean();
  if (!item) throw ApiError.notFound('Order item not found', 'ORDER_ITEM_NOT_FOUND');

  const order = await Order.findById(item.orderId).lean();
  const payment = await Payment.findOne({
    participantId: item.participantId,
    status: { $in: [PAYMENT_STATUSES.CAPTURED, PAYMENT_STATUSES.PARTIALLY_REFUNDED] },
  }).lean();
  const priorRefunds = payment
    ? await Refund.find({ paymentId: payment._id, status: { $in: ACTIVE_REFUND_STATUSES } }).lean()
    : [];
  const alreadyRefundedPaise = (priorRefunds || []).reduce((sum, r) => sum + (r.amountPaise || 0), 0);

  const eligibility = evaluateOrderItemCancellationEligibility({
    item,
    order,
    payment,
    alreadyRefundedPaise,
    userRole: req.user.role,
    userId: req.user._id,
  });

  if (!eligibility.allowed && eligibility.code === 'NOT_AUTHORIZED') {
    throw ApiError.forbidden(eligibility.message);
  }

  res.status(200).json({ success: true, data: { eligibility } });
});

export const getOrderCancellationEligibility = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    throw ApiError.badRequest('Invalid order id', null, 'INVALID_ID');
  }

  const order = await Order.findById(id).lean();
  if (!order) throw ApiError.notFound('Order not found', 'ORDER_NOT_FOUND');

  const items = await OrderItem.find({ orderId: order._id }).lean();
  const participantIds = [...new Set((items || []).map((i) => String(i.participantId)))];
  const payments =
    participantIds.length > 0 && typeof Payment.find === 'function'
      ? await Payment.find({
          participantId: { $in: participantIds },
          status: { $in: [PAYMENT_STATUSES.CAPTURED, PAYMENT_STATUSES.PARTIALLY_REFUNDED] },
        }).lean()
      : [];

  const paymentsByParticipant = new Map((payments || []).map((p) => [String(p.participantId), p]));
  const paymentIds = (payments || []).map((p) => p._id);
  const refunds =
    paymentIds.length > 0
      ? await Refund.find({ paymentId: { $in: paymentIds }, status: { $in: ACTIVE_REFUND_STATUSES } }).lean()
      : [];

  const refundedByPayment = new Map();
  for (const r of refunds || []) {
    const key = String(r.paymentId);
    refundedByPayment.set(key, (refundedByPayment.get(key) || 0) + (r.amountPaise || 0));
  }

  const eligibility = evaluateOrderCancellationEligibility({
    order,
    items: items || [],
    paymentsByParticipant,
    refundedByPayment,
    userRole: req.user.role,
    userId: req.user._id,
  });

  if (!eligibility.allowed && eligibility.code === 'NOT_AUTHORIZED') {
    throw ApiError.forbidden(eligibility.message);
  }

  res.status(200).json({ success: true, data: { eligibility } });
});

/**
 * Participant-specific partial order item cancellation with lifecycle policy enforcement,
 * idempotency protection, CancellationRequest tracking, deduplicated Refund creation
 * (always REQUESTED — never COMPLETED before Razorpay confirmation), and notifications.
 */
export const cancelOrderItem = asyncHandler(async (req, res) => {
  const { itemId } = req.params;
  if (!mongoose.isValidObjectId(itemId)) {
    throw ApiError.badRequest('Invalid order item id', null, 'INVALID_ID');
  }
  const data = parseOrThrow(cancelOrderItemSchema, req.body);

  if (data.idempotencyKey && typeof CancellationRequest.findOne === 'function') {
    const existingByKey = await CancellationRequest.findOne({
      idempotencyKey: data.idempotencyKey,
    }).lean();
    if (existingByKey) {
      return res.status(200).json({
        success: true,
        idempotentReplay: true,
        data: { cancellationRequest: existingByKey },
      });
    }
  }

  const result = await runInTransaction(async (session) => {
    const item = await withSession(OrderItem.findById(itemId), session);
    if (!item) {
      throw ApiError.notFound('Order item not found', 'ORDER_ITEM_NOT_FOUND');
    }

    const order = await withSession(Order.findById(item.orderId), session);
    const payment = await withSession(
      Payment.findOne({
        participantId: item.participantId,
        status: {
          $in: [PAYMENT_STATUSES.CAPTURED, PAYMENT_STATUSES.PARTIALLY_REFUNDED],
        },
      }),
      session
    );

    const priorRefunds = payment
      ? await withSession(
          Refund.find({
            paymentId: payment._id,
            status: { $in: ACTIVE_REFUND_STATUSES },
          }),
          session
        )
      : [];
    const alreadyClaimed = Array.isArray(priorRefunds)
      ? priorRefunds.reduce((sum, r) => sum + (r.amountPaise || 0), 0)
      : 0;

    const eligibility = evaluateOrderItemCancellationEligibility({
      item,
      order,
      payment,
      alreadyRefundedPaise: alreadyClaimed,
      userRole: req.user.role,
      userId: req.user._id,
    });

    if (!eligibility.allowed) {
      const status = eligibility.code === 'NOT_AUTHORIZED' ? 403 : 409;
      throw new ApiError(status, eligibility.message, { code: eligibility.code });
    }

    const refundPreview = eligibility.refundPreview || {};
    const eligiblePaise = refundPreview.refundablePaise || 0;

    // Tickets already issued, retailer-confirmed orders, or processing items require manual review
    if (eligibility.requiresManualReview) {
      if (typeof CancellationRequest.findOne === 'function') {
        const pendingDup = await withSession(
          CancellationRequest.findOne({
            targetType: CANCELLATION_TARGET_TYPES.ORDER_ITEM,
            targetId: item._id,
            status: CANCELLATION_STATUSES.PENDING_REVIEW,
          }),
          session
        );
        if (pendingDup) {
          return { item, order, refund: null, cancellationRequest: pendingDup, requiresManualReview: true, idempotentReplay: true };
        }
      }

      const cancellationRequest =
        typeof CancellationRequest.create === 'function'
          ? await CancellationRequest.create({
              targetType: CANCELLATION_TARGET_TYPES.ORDER_ITEM,
              targetId: item._id,
              poolId: item.poolId,
              orderId: item.orderId,
              orderItemId: item._id,
              participantId: item.participantId,
              paymentId: payment?._id || null,
              requestedBy: req.user._id,
              requestedByRole: req.user.role,
              reasonCode: data.reasonCode,
              reason: data.reason,
              status: CANCELLATION_STATUSES.PENDING_REVIEW,
              requiresManualReview: true,
              retailerCancellationRequired: eligibility.retailerVerificationRequired,
              pricingSnapshot: {
                paidPaise: refundPreview.paidPaise || 0,
                discountPaise: refundPreview.discountPaise || 0,
                taxPaise: refundPreview.taxPaise || 0,
                shippingPaise: refundPreview.shippingPaise || 0,
                platformFeePaise: refundPreview.platformFeePaise || 0,
                nonRefundableFeePaise: refundPreview.nonRefundableFeePaise || 0,
                refundablePaise: eligiblePaise,
              },
              ...(data.idempotencyKey ? { idempotencyKey: data.idempotencyKey } : {}),
            })
          : null;

      await recordAuditLog({
        req,
        actorId: req.user._id,
        actorRole: req.user.role,
        action: 'ORDER_ITEM_CANCELLATION_REQUESTED',
        entityType: 'OrderItem',
        entityId: item._id,
        metadata: {
          reasonCode: data.reasonCode,
          reason: data.reason,
          policyType: eligibility.policyType,
        },
      });

      return { item, order, refund: null, cancellationRequest, requiresManualReview: true, eligibility };
    }

    const now = new Date();
    item.fulfillmentStatus = FULFILLMENT_STATUSES.CANCELLED;
    item.cancelledAt = now;
    await item.save();

    const fulfillment = await withSession(Fulfillment.findOne({ orderItemId: item._id }), session);
    if (fulfillment) {
      fulfillment.status = FULFILLMENT_STATUSES.CANCELLED;
      fulfillment.history.push({
        status: FULFILLMENT_STATUSES.CANCELLED,
        note: `Item cancelled: ${data.reason}`,
        updatedBy: req.user._id,
        at: now,
      });
      await fulfillment.save();
    }

    const participant = await withSession(PoolParticipant.findById(item.participantId), session);
    if (participant && participant.status !== PARTICIPANT_STATUSES.CANCELLED) {
      participant.status = PARTICIPANT_STATUSES.CANCELLED;
      participant.cancelledAt = now;
      await participant.save();
    }

    const siblingItems = await withSession(OrderItem.find({ orderId: item.orderId }), session);
    const allCancelled =
      Array.isArray(siblingItems) &&
      siblingItems.length > 0 &&
      siblingItems.every((si) => si.fulfillmentStatus === FULFILLMENT_STATUSES.CANCELLED);

    if (order) {
      order.status = allCancelled ? ORDER_STATUSES.CANCELLED : ORDER_STATUSES.PARTIALLY_CANCELLED;
      await order.save();
    }

    // Create deduplicated refund request in exact integer paise if captured payment exists
    let refund = null;
    const existingItemRefund = await withSession(
      Refund.findOne({
        orderItemId: item._id,
        status: { $in: ACTIVE_REFUND_STATUSES },
      }),
      session
    );

    if (!existingItemRefund && payment && eligiblePaise > 0) {
      refund = await Refund.create({
        paymentId: payment._id,
        poolId: item.poolId,
        userId: item.userId,
        orderItemId: item._id,
        amountPaise: eligiblePaise,
        nonRefundableFeePaise: refundPreview.nonRefundableFeePaise || 0,
        reason: `Order item cancelled: ${data.reason}`,
        status: REFUND_STATUSES.REQUESTED,
        idempotencyKey: `item_cancel_${item._id}`,
      });
    }

    const cancellationRequest =
      typeof CancellationRequest.create === 'function'
        ? await CancellationRequest.create({
            targetType: CANCELLATION_TARGET_TYPES.ORDER_ITEM,
            targetId: item._id,
            poolId: item.poolId,
            orderId: item.orderId,
            orderItemId: item._id,
            participantId: item.participantId,
            paymentId: payment?._id || null,
            refundId: refund?._id || null,
            requestedBy: req.user._id,
            requestedByRole: req.user.role,
            reasonCode: data.reasonCode,
            reason: data.reason,
            status: CANCELLATION_STATUSES.COMPLETED,
            requiresManualReview: false,
            pricingSnapshot: {
              paidPaise: refundPreview.paidPaise || 0,
              discountPaise: refundPreview.discountPaise || 0,
              taxPaise: refundPreview.taxPaise || 0,
              shippingPaise: refundPreview.shippingPaise || 0,
              platformFeePaise: refundPreview.platformFeePaise || 0,
              nonRefundableFeePaise: refundPreview.nonRefundableFeePaise || 0,
              refundablePaise: eligiblePaise,
            },
            ...(data.idempotencyKey ? { idempotencyKey: data.idempotencyKey } : {}),
          })
        : null;

    await recordAuditLog({
      req,
      actorId: req.user._id,
      actorRole: req.user.role,
      action: 'ORDER_ITEM_CANCELLED',
      entityType: 'OrderItem',
      entityId: item._id,
      afterState: {
        fulfillmentStatus: item.fulfillmentStatus,
        orderStatus: order?.status || null,
        refundId: refund ? String(refund._id) : null,
        refundAmountPaise: refund?.amountPaise ?? 0,
      },
      metadata: { reasonCode: data.reasonCode, reason: data.reason },
    });

    return { item, order, refund, cancellationRequest, requiresManualReview: false };
  });

  if (result.requiresManualReview && !result.idempotentReplay) {
    await notifyUsers({
      userIds: [result.item.userId],
      type: 'CANCELLATION_REQUESTED',
      title: `Cancellation under review: ${result.item.titleSnapshot}`,
      message: result.eligibility?.message || 'Your cancellation request is pending manual review.',
      ctaLabel: 'View Orders',
      ctaPath: '/orders',
      data: { orderItemId: String(result.item._id) },
    });
    return res.status(202).json({ success: true, data: result });
  }

  if (!result.idempotentReplay) {
    await notifyUsers({
      userIds: [result.item.userId],
      type: 'ORDER_CANCELLED',
      title: `Item cancelled: ${result.item.titleSnapshot}`,
      message: result.refund
        ? `Your item "${result.item.titleSnapshot}" was cancelled. A refund request of ₹${(
            result.refund.amountPaise / 100
          ).toFixed(2)} is pending processing.`
        : `Your item "${result.item.titleSnapshot}" was cancelled.`,
      ctaLabel: 'View Payments & Refunds',
      ctaPath: '/payments',
      data: {
        orderItemId: String(result.item._id),
        refundId: result.refund ? String(result.refund._id) : '',
      },
    });
  }

  return res.status(200).json({
    success: true,
    data: result,
  });
});

/**
 * Cancels all eligible owned items in a master order (full order cancellation).
 * Refuses if any active owned item is SHIPPED, OUT_FOR_DELIVERY, or DELIVERED.
 */
export const cancelOrder = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    throw ApiError.badRequest('Invalid order id', null, 'INVALID_ID');
  }
  const data = parseOrThrow(cancelOrderSchema, req.body);

  const order = await Order.findById(id);
  if (!order) throw ApiError.notFound('Order not found', 'ORDER_NOT_FOUND');

  const items = await OrderItem.find({ orderId: order._id });
  const isAdmin = [USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN].includes(req.user.role);
  const targetItems = (items || []).filter(
    (i) =>
      i.fulfillmentStatus !== FULFILLMENT_STATUSES.CANCELLED &&
      !i.cancelledAt &&
      (isAdmin || String(i.userId) === String(req.user._id))
  );

  if (targetItems.length === 0) {
    const ownsAny = isAdmin || (items || []).some((i) => String(i.userId) === String(req.user._id));
    if (!ownsAny) throw ApiError.forbidden('You do not have access to cancel this order');
    throw ApiError.conflict('No cancellable items remain in this order', 'ALREADY_CANCELLED');
  }

  const participantIds = [...new Set(targetItems.map((i) => String(i.participantId)))];
  const payments =
    typeof Payment.find === 'function'
      ? await Payment.find({
          participantId: { $in: participantIds },
          status: { $in: [PAYMENT_STATUSES.CAPTURED, PAYMENT_STATUSES.PARTIALLY_REFUNDED] },
        }).lean()
      : [];
  const paymentsByParticipant = new Map((payments || []).map((p) => [String(p.participantId), p]));
  const paymentIds = (payments || []).map((p) => p._id);
  const priorRefunds =
    paymentIds.length > 0
      ? await Refund.find({ paymentId: { $in: paymentIds }, status: { $in: ACTIVE_REFUND_STATUSES } }).lean()
      : [];
  const refundedByPayment = new Map();
  for (const r of priorRefunds || []) {
    const k = String(r.paymentId);
    refundedByPayment.set(k, (refundedByPayment.get(k) || 0) + (r.amountPaise || 0));
  }

  const eligibility = evaluateOrderCancellationEligibility({
    order,
    items: items || [],
    paymentsByParticipant,
    refundedByPayment,
    userRole: req.user.role,
    userId: req.user._id,
  });

  if (!eligibility.allowed) {
    const status = eligibility.code === 'NOT_AUTHORIZED' ? 403 : 409;
    throw new ApiError(status, eligibility.message, { code: eligibility.code });
  }

  if (eligibility.requiresManualReview) {
    const cancellationRequest = await CancellationRequest.create({
      targetType: CANCELLATION_TARGET_TYPES.ORDER,
      targetId: order._id,
      poolId: order.poolId,
      orderId: order._id,
      requestedBy: req.user._id,
      requestedByRole: req.user.role,
      reasonCode: data.reasonCode,
      reason: data.reason,
      status: CANCELLATION_STATUSES.PENDING_REVIEW,
      requiresManualReview: true,
      retailerCancellationRequired: eligibility.retailerVerificationRequired,
      pricingSnapshot: {
        paidPaise: eligibility.refundPreview?.paidPaise || 0,
        nonRefundableFeePaise: eligibility.refundPreview?.nonRefundableFeePaise || 0,
        refundablePaise: eligibility.refundPreview?.refundablePaise || 0,
      },
      ...(data.idempotencyKey ? { idempotencyKey: data.idempotencyKey } : {}),
    });

    await notifyUsers({
      userIds: [...new Set(targetItems.map((i) => i.userId))],
      type: 'CANCELLATION_REQUESTED',
      title: `Order cancellation requested: ${order.orderNumber}`,
      message: eligibility.message,
      ctaLabel: 'View Orders',
      ctaPath: '/orders',
      data: { orderId: String(order._id), orderNumber: order.orderNumber },
    });

    return res.status(202).json({
      success: true,
      data: { order, cancellationRequest, requiresManualReview: true },
    });
  }

  const now = new Date();
  const createdRefunds = [];

  for (const item of targetItems) {
    item.fulfillmentStatus = FULFILLMENT_STATUSES.CANCELLED;
    item.cancelledAt = now;
    await item.save();

    const ful = await Fulfillment.findOne({ orderItemId: item._id });
    if (ful) {
      ful.status = FULFILLMENT_STATUSES.CANCELLED;
      ful.history.push({
        status: FULFILLMENT_STATUSES.CANCELLED,
        note: `Order cancelled: ${data.reason}`,
        updatedBy: req.user._id,
        at: now,
      });
      await ful.save();
    }

    const part = await PoolParticipant.findById(item.participantId);
    if (part && part.status !== PARTICIPANT_STATUSES.CANCELLED) {
      part.status = PARTICIPANT_STATUSES.CANCELLED;
      part.cancelledAt = now;
      await part.save();
    }

    const payment = paymentsByParticipant.get(String(item.participantId));
    if (payment) {
      const existingItemRefund = await Refund.findOne({
        orderItemId: item._id,
        status: { $in: ACTIVE_REFUND_STATUSES },
      });
      const already = refundedByPayment.get(String(payment._id)) || 0;
      const eligiblePaise = Math.min(item.payablePaise, Math.max(0, payment.amountPaise - already));
      if (!existingItemRefund && eligiblePaise > 0) {
        const refund = await Refund.create({
          paymentId: payment._id,
          poolId: item.poolId,
          userId: item.userId,
          orderItemId: item._id,
          amountPaise: eligiblePaise,
          reason: `Order ${order.orderNumber} cancelled: ${data.reason}`,
          status: REFUND_STATUSES.REQUESTED,
          idempotencyKey: `item_cancel_${item._id}`,
        });
        createdRefunds.push(refund);
        refundedByPayment.set(String(payment._id), already + eligiblePaise);
      }
    }
  }

  const allCancelled = (items || []).every(
    (i) => i.fulfillmentStatus === FULFILLMENT_STATUSES.CANCELLED || i.cancelledAt
  );
  order.status = allCancelled ? ORDER_STATUSES.CANCELLED : ORDER_STATUSES.PARTIALLY_CANCELLED;
  await order.save();

  const cancellationRequest = await CancellationRequest.create({
    targetType: CANCELLATION_TARGET_TYPES.ORDER,
    targetId: order._id,
    poolId: order.poolId,
    orderId: order._id,
    requestedBy: req.user._id,
    requestedByRole: req.user.role,
    reasonCode: data.reasonCode,
    reason: data.reason,
    status: CANCELLATION_STATUSES.COMPLETED,
    requiresManualReview: false,
    pricingSnapshot: {
      paidPaise: eligibility.refundPreview?.paidPaise || 0,
      nonRefundableFeePaise: eligibility.refundPreview?.nonRefundableFeePaise || 0,
      refundablePaise: eligibility.refundPreview?.refundablePaise || 0,
    },
    ...(data.idempotencyKey ? { idempotencyKey: data.idempotencyKey } : {}),
  });

  await recordAuditLog({
    req,
    actorId: req.user._id,
    actorRole: req.user.role,
    action: 'ORDER_CANCELLED',
    entityType: 'Order',
    entityId: order._id,
    afterState: { status: order.status, cancelledItemCount: targetItems.length },
    metadata: { reasonCode: data.reasonCode, reason: data.reason },
  });

  await notifyUsers({
    userIds: [...new Set(targetItems.map((i) => i.userId))],
    type: 'ORDER_CANCELLED',
    title: `Order cancelled: ${order.orderNumber}`,
    message:
      createdRefunds.length > 0
        ? `Order ${order.orderNumber} was cancelled. ${createdRefunds.length} refund request(s) are pending processing.`
        : `Order ${order.orderNumber} was cancelled.`,
    ctaLabel: 'View Payments & Refunds',
    ctaPath: '/payments',
    data: { orderId: String(order._id), orderNumber: order.orderNumber },
  });

  return res.status(200).json({
    success: true,
    data: { order, cancelledItems: targetItems, refunds: createdRefunds, cancellationRequest },
  });
});
