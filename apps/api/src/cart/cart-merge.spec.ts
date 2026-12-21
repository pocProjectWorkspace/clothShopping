import { describe, expect, it } from 'vitest';

import { MAX_LINE_QUANTITY, mergeItems } from './cart-merge';

describe('mergeItems', () => {
  it('adds guest quantities to the account cart, capped per line', () => {
    const merged = mergeItems(
      [
        { variantId: 'a', quantity: 2 },
        { variantId: 'b', quantity: MAX_LINE_QUANTITY - 1 },
      ],
      [
        { variantId: 'a', quantity: 3 },
        { variantId: 'b', quantity: 5 },
        { variantId: 'c', quantity: 1 },
      ],
    );
    expect(merged).toEqual([
      { variantId: 'a', quantity: 5 },
      { variantId: 'b', quantity: MAX_LINE_QUANTITY },
      { variantId: 'c', quantity: 1 },
    ]);
  });

  it('keeps the account cart as it is when the guest bag is empty', () => {
    const current = [{ variantId: 'a', quantity: 1 }];
    expect(mergeItems(current, [])).toEqual(current);
  });

  it('collapses duplicate guest lines and drops non-positive quantities', () => {
    expect(
      mergeItems(
        [],
        [
          { variantId: 'a', quantity: 1 },
          { variantId: 'a', quantity: 2 },
          { variantId: 'b', quantity: 0 },
        ],
      ),
    ).toEqual([{ variantId: 'a', quantity: 3 }]);
  });
});
