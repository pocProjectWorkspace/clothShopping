import { describe, expect, it } from 'vitest';

import type { OrderItemRow } from '../db/schema';
import { creditFor } from './credit';

const item = (over: Partial<OrderItemRow>): OrderItemRow =>
  ({
    id: 'i1',
    orderId: 'o',
    variantId: 'v1',
    titleSnapshot: 'Kurta',
    size: 'M',
    colour: 'Mustard',
    quantity: 2,
    unitPrice: 34900,
    unitMrp: 39900,
    taxRateBp: 500,
    taxAmount: 3324,
    ...over,
  }) as OrderItemRow;

describe('creditFor', () => {
  it('refunds the paid price of the returned units with their share of tax and coupon', () => {
    const order = {
      couponDiscount: 10000,
      items: [
        item({}),
        item({ id: 'i2', variantId: 'v2', quantity: 1, unitPrice: 30200, taxAmount: 1438 }),
      ],
    };
    // Order value 69800 + 30200 = 100000; returning one kurta (34900) carries 34.9% of the coupon.
    const credit = creditFor(order, [{ orderItemId: 'i1', quantity: 1 }]);
    expect(credit.lines).toHaveLength(1);
    expect(credit.lines[0]).toMatchObject({ quantity: 1, taxAmount: 1662, couponShare: 3490 });
    expect(credit).toMatchObject({
      subtotal: 34900,
      couponDiscount: 3490,
      taxTotal: 1662,
      total: 31410,
    });
  });

  it('is the whole line when everything comes back and there was no coupon', () => {
    const credit = creditFor({ couponDiscount: 0, items: [item({})] }, [
      { orderItemId: 'i1', quantity: 2 },
    ]);
    expect(credit).toMatchObject({
      subtotal: 69800,
      couponDiscount: 0,
      taxTotal: 3324,
      total: 69800,
    });
  });

  it('refuses an item that is not on the order', () => {
    expect(() =>
      creditFor({ couponDiscount: 0, items: [item({})] }, [{ orderItemId: 'x', quantity: 1 }]),
    ).toThrow(RangeError);
  });
});
