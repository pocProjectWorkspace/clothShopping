import { describe, expect, it } from 'vitest';

import { discountPercent, lineTotal, priceBag } from './pricing.js';
import { markets } from './markets.js';

describe('discountPercent', () => {
  it('rounds to the nearest whole percent', () => {
    expect(discountPercent(34900, 99900)).toBe(65);
    expect(discountPercent(59900, 189900)).toBe(68);
    expect(discountPercent(64900, 179900)).toBe(64);
  });

  it('is zero when the price is not below the MRP', () => {
    expect(discountPercent(99900, 99900)).toBe(0);
    expect(discountPercent(109900, 99900)).toBe(0);
  });
});

describe('lineTotal', () => {
  it('multiplies the unit price by the quantity', () => {
    expect(lineTotal(34900, 3)).toBe(104700);
  });

  it('rejects a quantity that is not a positive integer', () => {
    expect(() => lineTotal(34900, 0)).toThrow();
    expect(() => lineTotal(34900, 1.5)).toThrow();
    expect(() => lineTotal(34900, -1)).toThrow();
  });
});

describe('priceBag', () => {
  const lines = [
    { unitPrice: 34900, unitMrp: 99900, quantity: 1 },
    { unitPrice: 44900, unitMrp: 129900, quantity: 1 },
  ];
  const save50 = { code: 'SAVE50', kind: 'flat' as const, value: 5000, minOrder: 49900 };

  it('matches the bag screen: MRP, discount, coupon, free delivery, total and savings', () => {
    const bag = priceBag({ lines, market: markets.IN, coupon: save50 });
    expect(bag).toEqual({
      currency: 'INR',
      itemCount: 2,
      totalMrp: 229800,
      subtotal: 79800,
      productDiscount: 150000,
      couponDiscount: 5000,
      couponApplied: true,
      deliveryFee: 0,
      total: 74800,
      savings: 155000,
    });
  });

  it('charges the market delivery fee below the free-delivery threshold', () => {
    const bag = priceBag({
      lines: [{ unitPrice: 29900, unitMrp: 59900, quantity: 1 }],
      market: markets.IN,
    });
    expect(bag.deliveryFee).toBe(markets.IN.deliveryFee);
    expect(bag.total).toBe(29900 + markets.IN.deliveryFee);
  });

  it('does not apply a coupon under its minimum order', () => {
    const bag = priceBag({
      lines: [{ unitPrice: 29900, unitMrp: 59900, quantity: 1 }],
      market: markets.IN,
      coupon: save50,
    });
    expect(bag.couponApplied).toBe(false);
    expect(bag.couponDiscount).toBe(0);
  });

  it('caps a percent coupon at its maximum discount', () => {
    const bag = priceBag({
      lines,
      market: markets.IN,
      coupon: { code: 'TEN', kind: 'percent', value: 10, minOrder: 0, maxDiscount: 5000 },
    });
    expect(bag.couponDiscount).toBe(5000);
  });

  it('floors a percent coupon to whole minor units', () => {
    const bag = priceBag({
      lines: [{ unitPrice: 33333, unitMrp: 33333, quantity: 1 }],
      market: markets.IN,
      coupon: { code: 'TEN', kind: 'percent', value: 10, minOrder: 0 },
    });
    expect(bag.couponDiscount).toBe(3333);
  });

  it('never lets a flat coupon exceed the subtotal', () => {
    const bag = priceBag({
      lines: [{ unitPrice: 2000, unitMrp: 2000, quantity: 1 }],
      market: markets.IN,
      coupon: { code: 'BIG', kind: 'flat', value: 5000, minOrder: 0 },
    });
    expect(bag.couponDiscount).toBe(2000);
    expect(bag.total).toBe(markets.IN.deliveryFee);
  });

  it('prices an empty bag as zero with no delivery fee', () => {
    const bag = priceBag({ lines: [], market: markets.AE });
    expect(bag.total).toBe(0);
    expect(bag.deliveryFee).toBe(0);
    expect(bag.currency).toBe('AED');
    expect(bag.itemCount).toBe(0);
  });

  it('counts quantities, not lines, in itemCount', () => {
    const bag = priceBag({
      lines: [{ unitPrice: 1000, unitMrp: 1000, quantity: 3 }],
      market: markets.AE,
    });
    expect(bag.itemCount).toBe(3);
  });
});
