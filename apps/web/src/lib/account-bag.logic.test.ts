import { describe, expect, it } from 'vitest';

import { quantityAfterAdd } from './account-bag.logic';

describe('quantityAfterAdd', () => {
  const lines = [
    { variantId: 'a', quantity: 2 },
    { variantId: 'b', quantity: 10 },
  ];

  it('adds one to a line already in the cart', () => {
    expect(quantityAfterAdd(lines, 'a')).toBe(3);
  });

  it('starts a new line at one', () => {
    expect(quantityAfterAdd(lines, 'c')).toBe(1);
  });

  it('never goes past the per-line cap', () => {
    expect(quantityAfterAdd(lines, 'b')).toBe(10);
  });
});
