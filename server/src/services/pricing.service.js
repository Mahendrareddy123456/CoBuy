import { calculatePoolPricing } from '@cobuy/shared';

/**
 * Server-authoritative pool pricing computation using real DB Offer + PoolParticipant records.
 * Never trusts client-supplied item prices or discounts.
 */
export function computePoolPricing({ offer, participants, taxPaise = 0, shippingPaise = 0, platformFeePaise = 0 }) {
  const activeParticipants = participants.filter(
    (p) => !['CANCELLED', 'REFUNDED', 'EXPIRED'].includes(p.status)
  );
  if (activeParticipants.length === 0) {
    return null;
  }

  const items = activeParticipants.map((p) => {
    const qty = Math.max(1, Number.parseInt(p.quantity, 10) || 1);
    const unitPrice = p.originalValuePaise;
    return {
      participantKey: String(p._id || p.userId),
      label: String(p.userId),
      originalValuePaise: unitPrice * qty,
      unitValuesPaise: Array.from({ length: qty }, () => unitPrice),
    };
  });

  return calculatePoolPricing({
    items,
    offerType: offer.offerType,
    discountPercent: offer.discountPercent || 0,
    flatDiscountPaise: offer.flatDiscountPaise || 0,
    maxDiscountPaise: offer.maxDiscountPaise ?? null,
    taxPaise,
    shippingPaise,
    platformFeePaise,
  });
}
