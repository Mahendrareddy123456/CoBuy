import { OFFER_TYPES } from './constants.js';

/**
 * Money & value-based proportional pricing engine.
 * All monetary amounts are strictly integer paise (1 INR = 100 paise)
 * to eliminate IEEE-754 floating-point drift.
 */

export function assertNonNegativeIntegerPaise(value, fieldName = 'amountPaise') {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new TypeError(`${fieldName} must be a non-negative safe integer in paise`);
  }
  return value;
}

export function rupeesToPaise(rupees) {
  const num = Number(rupees);
  if (!Number.isFinite(num) || num < 0) {
    throw new TypeError('Rupee amount must be a finite non-negative number');
  }
  return Math.round(num * 100);
}

export function paiseToRupees(paise) {
  assertNonNegativeIntegerPaise(paise, 'paise');
  return paise / 100;
}

export function formatINR(paise, { showPaise = false } = {}) {
  const safe = Number.isSafeInteger(paise) ? paise : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: showPaise ? 2 : 0,
    maximumFractionDigits: showPaise ? 2 : 0,
  }).format(safe / 100);
}

/**
 * Largest-remainder allocation (Hamilton method) ensuring allocated integer paise
 * always sum EXACTLY to targetTotalPaise.
 */
export function allocateProportionally(targetTotalPaise, weights) {
  assertNonNegativeIntegerPaise(targetTotalPaise, 'targetTotalPaise');
  if (!Array.isArray(weights) || weights.length === 0) {
    throw new TypeError('weights must be a non-empty array');
  }
  weights.forEach((w, i) => assertNonNegativeIntegerPaise(w, `weights[${i}]`));

  const totalWeight = weights.reduce((acc, w) => acc + w, 0);
  if (totalWeight === 0) {
    const base = Math.floor(targetTotalPaise / weights.length);
    const rem = targetTotalPaise - base * weights.length;
    return weights.map((_, i) => base + (i < rem ? 1 : 0));
  }

  const exact = weights.map((w) => (targetTotalPaise * w) / totalWeight);
  const floors = exact.map((val) => Math.floor(val));
  let remainder = targetTotalPaise - floors.reduce((acc, v) => acc + v, 0);

  const ranked = exact
    .map((val, idx) => ({ idx, frac: val - floors[idx], weight: weights[idx] }))
    .sort((a, b) => b.frac - a.frac || b.weight - a.weight || a.idx - b.idx);

  for (let i = 0; i < remainder; i += 1) {
    floors[ranked[i].idx] += 1;
  }

  return floors;
}

/**
 * Calculate eligible promotional discount in integer paise for a list of item prices.
 * Supports 1+1, BOGO (lowest free per pair), B2G1 (lowest free per trio), PERCENTAGE, FLAT, THEATER_PROMO.
 */
export function calculateEligibleDiscountPaise({
  itemValuesPaise,
  offerType,
  discountPercent = 0,
  flatDiscountPaise = 0,
  maxDiscountPaise = null,
}) {
  if (!Array.isArray(itemValuesPaise) || itemValuesPaise.length === 0) {
    return 0;
  }
  const sortedAsc = [...itemValuesPaise]
    .map((v, i) => assertNonNegativeIntegerPaise(v, `itemValuesPaise[${i}]`))
    .sort((a, b) => a - b);

  const totalOriginalPaise = sortedAsc.reduce((sum, v) => sum + v, 0);
  let discount = 0;

  switch (offerType) {
    case OFFER_TYPES.ONE_PLUS_ONE:
    case OFFER_TYPES.BUY_1_GET_1:
    case OFFER_TYPES.THEATER_PROMO: {
      const freeCount = Math.floor(sortedAsc.length / 2);
      // Standard retailer rule: lowest-priced items in pairs are discounted free.
      for (let i = 0; i < freeCount; i += 1) {
        discount += sortedAsc[i];
      }
      break;
    }
    case OFFER_TYPES.BUY_2_GET_1: {
      const freeCount = Math.floor(sortedAsc.length / 3);
      for (let i = 0; i < freeCount; i += 1) {
        discount += sortedAsc[i];
      }
      break;
    }
    case OFFER_TYPES.PERCENTAGE_DISCOUNT: {
      const pct = Math.min(100, Math.max(0, Number(discountPercent) || 0));
      discount = Math.round((totalOriginalPaise * pct) / 100);
      break;
    }
    case OFFER_TYPES.FLAT_DISCOUNT: {
      discount = assertNonNegativeIntegerPaise(flatDiscountPaise, 'flatDiscountPaise');
      break;
    }
    default: {
      discount = 0;
    }
  }

  if (maxDiscountPaise !== null && maxDiscountPaise !== undefined) {
    assertNonNegativeIntegerPaise(maxDiscountPaise, 'maxDiscountPaise');
    discount = Math.min(discount, maxDiscountPaise);
  }

  return Math.min(discount, totalOriginalPaise);
}

/**
 * Full proportional pool pricing breakdown:
 *   Individual Share   = Individual Original Value / Total Original Value
 *   Individual Payable = Pool Payable × Individual Share (reconciled via largest remainder)
 */
export function calculatePoolPricing({
  items,
  offerType,
  discountPercent = 0,
  flatDiscountPaise = 0,
  maxDiscountPaise = null,
  taxPaise = 0,
  shippingPaise = 0,
  platformFeePaise = 0,
}) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new TypeError('items must be a non-empty array');
  }

  assertNonNegativeIntegerPaise(taxPaise, 'taxPaise');
  assertNonNegativeIntegerPaise(shippingPaise, 'shippingPaise');
  assertNonNegativeIntegerPaise(platformFeePaise, 'platformFeePaise');

  const values = items.map((item, i) =>
    assertNonNegativeIntegerPaise(item.originalValuePaise, `items[${i}].originalValuePaise`)
  );
  // Expand multi-quantity items into individual unit prices when supplied,
  // ensuring 1+1 / BOGO / B2G1 count actual units instead of bundled totals.
  const unitValuesPaise = items.flatMap((item, i) => {
    if (Array.isArray(item.unitValuesPaise) && item.unitValuesPaise.length > 0) {
      return item.unitValuesPaise.map((u, ui) =>
        assertNonNegativeIntegerPaise(u, `items[${i}].unitValuesPaise[${ui}]`)
      );
    }
    return [values[i]];
  });
  const totalOriginalPaise = values.reduce((sum, v) => sum + v, 0);

  const totalDiscountPaise = calculateEligibleDiscountPaise({
    itemValuesPaise: unitValuesPaise,
    offerType,
    discountPercent,
    flatDiscountPaise,
    maxDiscountPaise,
  });

  const netMerchandisePaise = totalOriginalPaise - totalDiscountPaise;
  const poolPayablePaise = netMerchandisePaise + taxPaise + shippingPaise + platformFeePaise;

  const allocatedDiscounts = allocateProportionally(totalDiscountPaise, values);
  const allocatedTaxes = allocateProportionally(taxPaise, values);
  const allocatedShipping = allocateProportionally(shippingPaise, values);
  const allocatedFees = allocateProportionally(platformFeePaise, values);

  const breakdown = items.map((item, i) => {
    const shareRatio = totalOriginalPaise > 0 ? values[i] / totalOriginalPaise : 1 / items.length;
    const discount = allocatedDiscounts[i];
    const tax = allocatedTaxes[i];
    const shipping = allocatedShipping[i];
    const fee = allocatedFees[i];
    const payable = values[i] - discount + tax + shipping + fee;
    const netSavings = values[i] - (values[i] - discount);

    return {
      participantKey: item.participantKey ?? `participant-${i + 1}`,
      label: item.label ?? `Participant ${i + 1}`,
      originalValuePaise: values[i],
      shareRatio,
      sharePercent: Number((shareRatio * 100).toFixed(2)),
      discountPaise: discount,
      taxPaise: tax,
      shippingPaise: shipping,
      platformFeePaise: fee,
      payablePaise: payable,
      savingsPaise: netSavings,
    };
  });

  return {
    offerType,
    totalOriginalPaise,
    totalDiscountPaise,
    netMerchandisePaise,
    taxPaise,
    shippingPaise,
    platformFeePaise,
    poolPayablePaise,
    totalSavingsPaise: totalDiscountPaise,
    breakdown,
  };
}
