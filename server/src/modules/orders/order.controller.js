import crypto from 'node:crypto';
import mongoose from 'mongoose';
import {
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
import { emitToPool, SOCKET_EVENTS } from '../../sockets/index.js';
import {
  cancelOrderItemSchema,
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

const NON_CANCELLABLE_STATUSES = [
  FULFILLMENT_STATUSES.SHIPPED,
  FULFILLMENT_STATUSES.OUT_FOR_DELIVERY,
  FULFILLMENT_STATUSES.DELIVERED,
  FULFILLMENT_STATUSES.TICKET_ISSUED,
];

/**
 * Participant-specific partial order item cancellation.
 * Atomically cancels the owned OrderItem, Fulfillment, and PoolParticipant,
 * updates Order status (PARTIALLY_CANCELLED / CANCELLED), creates a deduplicated
 * Refund request in integer paise if a captured payment exists, and records AuditLog.
 */
export const cancelOrderItem = asyncHandler(async (req, res) => {
  const { itemId } = req.params;
  if (!mongoose.isValidObjectId(itemId)) {
    throw ApiError.badRequest('Invalid order item id', null, 'INVALID_ID');
  }
  const data = parseOrThrow(cancelOrderItemSchema, req.body);

  const result = await runInTransaction(async (session) => {
    const item = await withSession(OrderItem.findById(itemId), session);
    if (!item) {
      throw ApiError.notFound('Order item not found', 'ORDER_ITEM_NOT_FOUND');
    }

    const isAdmin = [USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN].includes(req.user.role);
    if (!isAdmin && String(item.userId) !== String(req.user._id)) {
      throw ApiError.forbidden('You do not own this order item');
    }

    if (item.fulfillmentStatus === FULFILLMENT_STATUSES.CANCELLED || item.cancelledAt) {
      throw ApiError.conflict('This order item is already cancelled', 'ALREADY_CANCELLED');
    }

    if (NON_CANCELLABLE_STATUSES.includes(item.fulfillmentStatus)) {
      throw ApiError.conflict(
        `Cannot cancel item in status ${item.fulfillmentStatus}`,
        'ITEM_NOT_CANCELLABLE'
      );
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

    // Update master order status
    const order = await withSession(Order.findById(item.orderId), session);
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
        status: {
          $in: [
            REFUND_STATUSES.REQUESTED,
            REFUND_STATUSES.APPROVED,
            REFUND_STATUSES.PROCESSING,
            REFUND_STATUSES.COMPLETED,
          ],
        },
      }),
      session
    );

    if (!existingItemRefund) {
      const payment = await withSession(
        Payment.findOne({
          participantId: item.participantId,
          status: {
            $in: [PAYMENT_STATUSES.CAPTURED, PAYMENT_STATUSES.PARTIALLY_REFUNDED],
          },
        }),
        session
      );

      if (payment) {
        const priorRefunds = await withSession(
          Refund.find({
            paymentId: payment._id,
            status: {
              $in: [
                REFUND_STATUSES.REQUESTED,
                REFUND_STATUSES.APPROVED,
                REFUND_STATUSES.PROCESSING,
                REFUND_STATUSES.COMPLETED,
              ],
            },
          }),
          session
        );
        const alreadyClaimed = Array.isArray(priorRefunds)
          ? priorRefunds.reduce((sum, r) => sum + (r.amountPaise || 0), 0)
          : 0;
        const remainingPaise = Math.max(0, payment.amountPaise - alreadyClaimed);
        const eligiblePaise = Math.min(item.payablePaise, remainingPaise);

        if (eligiblePaise > 0) {
          refund = await Refund.create({
            paymentId: payment._id,
            poolId: item.poolId,
            userId: item.userId,
            orderItemId: item._id,
            amountPaise: eligiblePaise,
            reason: `Order item cancelled: ${data.reason}`,
            status: REFUND_STATUSES.REQUESTED,
          });
        }
      }
    }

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
      metadata: { reason: data.reason },
    });

    return { item, order, refund };
  });

  res.status(200).json({
    success: true,
    data: result,
  });
});
