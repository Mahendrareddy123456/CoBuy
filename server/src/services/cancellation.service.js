import {
  FULFILLMENT_MODES,
  FULFILLMENT_STATUSES,
  ORDER_STATUSES,
  PARTICIPANT_STATUSES,
  PAYMENT_STATUSES,
  POOL_STATUSES,
  REFUND_STATUSES,
  USER_ROLES,
} from '@cobuy/shared';

function toSafeInt(val) {
  const n = Number(val ?? 0);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.trunc(n);
}

/**
 * Computes exact integer-paise refund breakdown from the original pricing snapshot.
 * Never returns a refund exceeding remaining captured balance.
 */
export function calculateRefundBreakdown({
  paidPaise = 0,
  alreadyRefundedPaise = 0,
  pricingSnapshot = null,
  fulfillmentMode = FULFILLMENT_MODES.SHIPPING,
  fulfillmentStatus = FULFILLMENT_STATUSES.PENDING,
  isAdminOrPlatformFault = false,
}) {
  const safePaid = toSafeInt(paidPaise);
  const safePrior = toSafeInt(alreadyRefundedPaise);
  const remainingCapturedPaise = Math.max(0, safePaid - safePrior);

  const discountPaise = toSafeInt(pricingSnapshot?.discountPaise);
  const taxPaise = toSafeInt(pricingSnapshot?.taxPaise);
  const shippingPaise = toSafeInt(pricingSnapshot?.shippingPaise);
  const platformFeePaise = toSafeInt(pricingSnapshot?.platformFeePaise);

  let nonRefundableFeePaise = 0;
  const policyNotes = [];

  if (!isAdminOrPlatformFault && platformFeePaise > 0 && remainingCapturedPaise > 0) {
    nonRefundableFeePaise += platformFeePaise;
    policyNotes.push('Platform fee is non-refundable on voluntary cancellation.');
  }

  if (
    !isAdminOrPlatformFault &&
    fulfillmentMode === FULFILLMENT_MODES.SHIPPING &&
    [FULFILLMENT_STATUSES.SHIPPED, FULFILLMENT_STATUSES.OUT_FOR_DELIVERY].includes(fulfillmentStatus)
  ) {
    nonRefundableFeePaise += shippingPaise;
    policyNotes.push('Shipping charges are non-refundable after dispatch.');
  }

  if (
    fulfillmentMode === FULFILLMENT_MODES.DIGITAL_TICKET &&
    fulfillmentStatus === FULFILLMENT_STATUSES.TICKET_ISSUED
  ) {
    policyNotes.push(
      'Issued movie tickets follow cinema/provider cancellation and convenience-fee policy.'
    );
  }

  const clampedNonRefundable = Math.min(remainingCapturedPaise, nonRefundableFeePaise);
  const refundablePaise = Math.max(0, remainingCapturedPaise - clampedNonRefundable);

  return {
    paidPaise: safePaid,
    alreadyRefundedPaise: safePrior,
    remainingCapturedPaise,
    discountPaise,
    taxPaise,
    shippingPaise,
    platformFeePaise,
    nonRefundableFeePaise: clampedNonRefundable,
    refundablePaise,
    policyNote: policyNotes.join(' ') || 'Full eligible balance calculated in exact integer paise.',
  };
}

/**
 * Evaluates whether a customer or admin can cancel a pool/split (or leave it).
 */
export function evaluatePoolCancellationEligibility({
  pool,
  participant = null,
  userRole = USER_ROLES.CUSTOMER,
  userId = null,
  payment = null,
  alreadyRefundedPaise = 0,
}) {
  if (!pool) {
    return { allowed: false, code: 'POOL_NOT_FOUND', message: 'Pool not found.' };
  }

  const isAdmin = [USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN].includes(userRole);
  const isCreator = userId && String(pool.creatorId) === String(userId);
  const isParticipant = Boolean(participant && participant.status !== PARTICIPANT_STATUSES.CANCELLED);

  if (!isAdmin && !isCreator && !isParticipant) {
    return {
      allowed: false,
      code: 'NOT_AUTHORIZED',
      message: 'You are not authorized to cancel this split.',
    };
  }

  const hasCapturedPayment = Boolean(
    payment &&
      [PAYMENT_STATUSES.CAPTURED, PAYMENT_STATUSES.PARTIALLY_REFUNDED].includes(payment.status)
  );
  const paidPaise = hasCapturedPayment ? toSafeInt(payment.amountPaise) : 0;
  const refundPreview = calculateRefundBreakdown({
    paidPaise,
    alreadyRefundedPaise,
    pricingSnapshot: participant?.pricingSnapshot || pool.pricingSnapshot || null,
    isAdminOrPlatformFault: isAdmin,
  });

  switch (pool.status) {
    case POOL_STATUSES.CANCELLED:
      return {
        allowed: false,
        code: 'ALREADY_CANCELLED',
        message: 'This split is already cancelled.',
        refundPreview,
      };
    case POOL_STATUSES.COMPLETED:
      return {
        allowed: false,
        code: 'COMPLETED_NOT_CANCELLABLE',
        message: 'Completed splits cannot be cancelled.',
        refundPreview,
      };
    case POOL_STATUSES.EXPIRED:
      return {
        allowed: false,
        code: 'POOL_EXPIRED',
        message: 'Expired splits cannot be cancelled.',
        refundPreview,
      };
    case POOL_STATUSES.OPEN:
    case POOL_STATUSES.FULL:
      return {
        allowed: true,
        requiresManualReview: false,
        retailerVerificationRequired: false,
        action: isCreator ? 'CANCEL_OR_LEAVE' : 'LEAVE_SPLIT',
        message:
          pool.status === POOL_STATUSES.FULL
            ? 'Split is full but not locked yet. Cancellation is allowed before processing.'
            : 'Cancellation is allowed while the split is open.',
        refundPreview,
      };
    case POOL_STATUSES.LOCKED:
      if (isAdmin) {
        return {
          allowed: true,
          requiresManualReview: false,
          retailerVerificationRequired: false,
          action: 'ADMIN_CANCEL',
          message: 'Admin controlled cancellation allowed for locked split.',
          refundPreview,
        };
      }
      return {
        allowed: false,
        code: 'POOL_LOCKED_CANCELLATION_BLOCKED',
        message: 'Ordinary customer cancellation is blocked once a split is locked.',
        refundPreview,
      };
    case POOL_STATUSES.AWAITING_PAYMENT:
      if (isAdmin) {
        return {
          allowed: true,
          requiresManualReview: false,
          retailerVerificationRequired: false,
          action: 'ADMIN_CANCEL',
          message: 'Admin can cancel awaiting-payment splits and handle captured refunds safely.',
          refundPreview,
        };
      }
      if (hasCapturedPayment) {
        return {
          allowed: true,
          requiresManualReview: true,
          retailerVerificationRequired: false,
          action: 'REQUEST_REVIEW',
          message:
            'Your payment is captured. Submitting cancellation creates a manual review request so other participants are not silently affected.',
          refundPreview,
        };
      }
      return {
        allowed: true,
        requiresManualReview: false,
        retailerVerificationRequired: false,
        action: 'CANCEL_PENDING_PAYMENT',
        message: 'Pending payment attempt can be cancelled safely without affecting captured funds.',
        refundPreview,
      };
    case POOL_STATUSES.CONFIRMED:
    case POOL_STATUSES.IN_FULFILLMENT:
      return {
        allowed: true,
        requiresManualReview: !isAdmin,
        retailerVerificationRequired: pool.status === POOL_STATUSES.IN_FULFILLMENT,
        action: isAdmin ? 'ADMIN_CONTROLLED_CANCEL' : 'REQUEST_REVIEW',
        message:
          'Confirmed splits require controlled cancellation. Refunds are processed only after review and provider confirmation.',
        refundPreview,
      };
    default:
      return {
        allowed: false,
        code: 'NOT_CANCELLABLE',
        message: `Split cannot be cancelled from status ${pool.status}.`,
        refundPreview,
      };
  }
}

/**
 * Evaluates cancellation eligibility for a single OrderItem.
 */
export function evaluateOrderItemCancellationEligibility({
  item,
  order = null,
  payment = null,
  alreadyRefundedPaise = 0,
  userRole = USER_ROLES.CUSTOMER,
  userId = null,
}) {
  if (!item) {
    return { allowed: false, code: 'ORDER_ITEM_NOT_FOUND', message: 'Order item not found.' };
  }
  const isAdmin = [USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN].includes(userRole);
  const isOwner = userId && String(item.userId) === String(userId);
  if (!isAdmin && !isOwner) {
    return {
      allowed: false,
      code: 'NOT_AUTHORIZED',
      message: 'You do not own this order item.',
    };
  }

  const paidPaise =
    payment &&
    [PAYMENT_STATUSES.CAPTURED, PAYMENT_STATUSES.PARTIALLY_REFUNDED].includes(payment.status)
      ? Math.min(toSafeInt(item.payablePaise), toSafeInt(payment.amountPaise))
      : 0;

  const refundPreview = calculateRefundBreakdown({
    paidPaise,
    alreadyRefundedPaise,
    pricingSnapshot: {
      discountPaise: item.discountPaise,
      payablePaise: item.payablePaise,
    },
    fulfillmentMode: item.fulfillmentMode,
    fulfillmentStatus: item.fulfillmentStatus,
    isAdminOrPlatformFault: isAdmin,
  });

  if (item.fulfillmentStatus === FULFILLMENT_STATUSES.CANCELLED || item.cancelledAt) {
    return {
      allowed: false,
      code: 'ALREADY_CANCELLED',
      message: 'This order item is already cancelled.',
      refundPreview,
    };
  }

  if (
    [FULFILLMENT_STATUSES.SHIPPED, FULFILLMENT_STATUSES.OUT_FOR_DELIVERY].includes(
      item.fulfillmentStatus
    )
  ) {
    return {
      allowed: false,
      code: 'ITEM_SHIPPED_NOT_CANCELLABLE',
      message: 'Ordinary cancellation is blocked once an item has shipped.',
      refundPreview,
    };
  }

  if (item.fulfillmentStatus === FULFILLMENT_STATUSES.DELIVERED) {
    return {
      allowed: false,
      code: 'USE_RETURN_POLICY',
      message: 'Delivered items must follow the return and refund policy.',
      refundPreview,
    };
  }

  if (
    item.fulfillmentMode === FULFILLMENT_MODES.DIGITAL_TICKET &&
    item.fulfillmentStatus === FULFILLMENT_STATUSES.TICKET_ISSUED
  ) {
    return {
      allowed: true,
      requiresManualReview: true,
      retailerVerificationRequired: true,
      policyType: 'CINEMA_POLICY',
      message:
        'Issued movie tickets follow cinema/provider cancellation policy and require manual verification before refund.',
      refundPreview,
    };
  }

  const retailerConfirmed = Boolean(
    order &&
      (order.status === ORDER_STATUSES.RETAILER_CONFIRMED ||
        order.status === ORDER_STATUSES.SUBMITTED_TO_RETAILER ||
        order.externalRetailerOrderRef)
  );
  if (
    retailerConfirmed ||
    [FULFILLMENT_STATUSES.PROCESSING, FULFILLMENT_STATUSES.PACKED].includes(item.fulfillmentStatus)
  ) {
    return {
      allowed: true,
      requiresManualReview: true,
      retailerVerificationRequired: retailerConfirmed,
      policyType: retailerConfirmed ? 'RETAILER_CONFIRMATION_REQUIRED' : 'PROCESSING_REVIEW',
      message: retailerConfirmed
        ? 'Order has been placed with the retailer. Retailer cancellation must be verified before any refund is processed.'
        : 'Item is currently being processed and requires admin review before cancellation.',
      refundPreview,
    };
  }

  return {
    allowed: true,
    requiresManualReview: false,
    retailerVerificationRequired: false,
    policyType: 'STANDARD',
    message: 'Item is eligible for cancellation.',
    refundPreview,
  };
}

/**
 * Evaluates full master order cancellation eligibility (only allowed when all non-cancelled items are eligible).
 */
export function evaluateOrderCancellationEligibility({
  order,
  items = [],
  paymentsByParticipant = new Map(),
  refundedByPayment = new Map(),
  userRole = USER_ROLES.CUSTOMER,
  userId = null,
}) {
  if (!order) {
    return { allowed: false, code: 'ORDER_NOT_FOUND', message: 'Order not found.' };
  }

  const isAdmin = [USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN].includes(userRole);
  const ownedItems = isAdmin
    ? items
    : items.filter((i) => userId && String(i.userId) === String(userId));

  if (!isAdmin && ownedItems.length === 0) {
    return {
      allowed: false,
      code: 'NOT_AUTHORIZED',
      message: 'You do not have access to cancel this order.',
    };
  }

  if (order.status === ORDER_STATUSES.CANCELLED) {
    return {
      allowed: false,
      code: 'ALREADY_CANCELLED',
      message: 'This order is already cancelled.',
      itemChecks: [],
    };
  }

  const activeItems = ownedItems.filter(
    (i) => i.fulfillmentStatus !== FULFILLMENT_STATUSES.CANCELLED && !i.cancelledAt
  );
  if (activeItems.length === 0) {
    return {
      allowed: false,
      code: 'ALREADY_CANCELLED',
      message: 'All eligible items in this order are already cancelled.',
      itemChecks: [],
    };
  }

  const itemChecks = activeItems.map((item) => {
    const payment = paymentsByParticipant.get(String(item.participantId)) || null;
    const alreadyRefundedPaise = payment
      ? toSafeInt(refundedByPayment.get(String(payment._id)))
      : 0;
    return {
      orderItemId: String(item._id),
      titleSnapshot: item.titleSnapshot,
      fulfillmentStatus: item.fulfillmentStatus,
      ...evaluateOrderItemCancellationEligibility({
        item,
        order,
        payment,
        alreadyRefundedPaise,
        userRole,
        userId,
      }),
    };
  });

  const blocked = itemChecks.find((c) => !c.allowed);
  const requiresManualReview = itemChecks.some((c) => c.requiresManualReview);
  const retailerVerificationRequired = itemChecks.some((c) => c.retailerVerificationRequired);

  const totalRefundablePaise = itemChecks.reduce(
    (sum, c) => sum + toSafeInt(c.refundPreview?.refundablePaise),
    0
  );
  const totalNonRefundablePaise = itemChecks.reduce(
    (sum, c) => sum + toSafeInt(c.refundPreview?.nonRefundableFeePaise),
    0
  );
  const totalPaidPaise = itemChecks.reduce(
    (sum, c) => sum + toSafeInt(c.refundPreview?.paidPaise),
    0
  );

  return {
    allowed: !blocked,
    code: blocked ? blocked.code : null,
    message: blocked
      ? blocked.message
      : requiresManualReview
        ? 'Order cancellation requires manual verification before refund.'
        : 'All eligible items in this order can be cancelled.',
    requiresManualReview,
    retailerVerificationRequired,
    refundPreview: {
      paidPaise: totalPaidPaise,
      nonRefundableFeePaise: totalNonRefundablePaise,
      refundablePaise: totalRefundablePaise,
    },
    itemChecks,
  };
}

export const ACTIVE_REFUND_STATUSES = Object.freeze([
  REFUND_STATUSES.REQUESTED,
  REFUND_STATUSES.APPROVED,
  REFUND_STATUSES.PROCESSING,
  REFUND_STATUSES.COMPLETED,
]);
