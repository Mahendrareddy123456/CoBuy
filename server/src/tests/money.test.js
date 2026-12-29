import { describe, expect, test } from '@jest/globals';
import {
  OFFER_TYPES,
  allocateProportionally,
  calculateEligibleDiscountPaise,
  calculatePoolPricing,
  rupeesToPaise,
} from '@cobuy/shared';

describe('Value-based proportional pricing engine (integer paise)', () => {
  test('converts rupees to exact integer paise', () => {
    expect(rupeesToPaise(1999.99)).toBe(199999);
    expect(rupeesToPaise(0)).toBe(0);
  });

  test('allocates odd paise using largest-remainder with exact sum preservation', () => {
    const allocated = allocateProportionally(100, [100, 100, 100]);
    expect(allocated.reduce((a, b) => a + b, 0)).toBe(100);
    expect(allocated).toEqual([34, 33, 33]);
  });

  test('applies lowest-item-free rule for 1+1 eyewear offers', () => {
    const discount = calculateEligibleDiscountPaise({
      itemValuesPaise: [250000, 150000],
      offerType: OFFER_TYPES.ONE_PLUS_ONE,
    });
    expect(discount).toBe(150000);
  });

  test('applies lowest-item-free-per-trio rule for fashion B2G1 offers', () => {
    const discount = calculateEligibleDiscountPaise({
      itemValuesPaise: [300000, 200000, 120000],
      offerType: OFFER_TYPES.BUY_2_GET_1,
    });
    expect(discount).toBe(120000);
  });

  test('calculates proportional payable breakdown with exact reconciliation including tax/shipping/fees', () => {
    const result = calculatePoolPricing({
      offerType: OFFER_TYPES.ONE_PLUS_ONE,
      items: [
        { participantKey: 'u1', label: 'Asha', originalValuePaise: 250000 },
        { participantKey: 'u2', label: 'Rohan', originalValuePaise: 150000 },
      ],
      taxPaise: 1001,
      shippingPaise: 9900,
      platformFeePaise: 500,
    });

    expect(result.totalOriginalPaise).toBe(400000);
    expect(result.totalDiscountPaise).toBe(150000);
    expect(result.poolPayablePaise).toBe(250000 + 1001 + 9900 + 500);

    const sumPayable = result.breakdown.reduce((sum, row) => sum + row.payablePaise, 0);
    const sumDiscount = result.breakdown.reduce((sum, row) => sum + row.discountPaise, 0);
    expect(sumPayable).toBe(result.poolPayablePaise);
    expect(sumDiscount).toBe(result.totalDiscountPaise);

    // Higher original value participant pays strictly more
    expect(result.breakdown[0].payablePaise).toBeGreaterThan(result.breakdown[1].payablePaise);
  });

  test('rejects non-integer floating paise values', () => {
    expect(() =>
      calculatePoolPricing({
        offerType: OFFER_TYPES.ONE_PLUS_ONE,
        items: [{ originalValuePaise: 123.45 }],
      })
    ).toThrow(TypeError);
  });
});
