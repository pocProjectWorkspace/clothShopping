import { describe, expect, it } from 'vitest';

import {
  addItem,
  MAX_QUANTITY,
  removeItem,
  removeItems,
  setQuantity,
  toggleWishlist,
} from './bag.logic';

describe('bag logic', () => {
  it('adds a new variant with quantity 1', () => {
    const items = addItem([], 'prod-01-v2');
    expect(items).toEqual([{ variantId: 'prod-01-v2', quantity: 1 }]);
  });

  it('increments an existing variant instead of duplicating it', () => {
    const items = addItem(addItem([], 'prod-01-v2'), 'prod-01-v2');
    expect(items).toEqual([{ variantId: 'prod-01-v2', quantity: 2 }]);
  });

  it('keeps insertion order when adding a second variant', () => {
    const items = addItem(addItem([], 'prod-01-v2'), 'prod-10-v1');
    expect(items.map((i) => i.variantId)).toEqual(['prod-01-v2', 'prod-10-v1']);
  });

  it('caps quantity at the maximum', () => {
    let items = addItem([], 'prod-01-v2');
    for (let i = 0; i < MAX_QUANTITY + 5; i++) items = addItem(items, 'prod-01-v2');
    expect(items[0]!.quantity).toBe(MAX_QUANTITY);
  });

  it('removes the line when quantity is set to zero', () => {
    const items = setQuantity(addItem([], 'prod-01-v2'), 'prod-01-v2', 0);
    expect(items).toEqual([]);
  });

  it('sets a quantity within bounds', () => {
    const items = setQuantity(addItem([], 'prod-01-v2'), 'prod-01-v2', 3);
    expect(items[0]!.quantity).toBe(3);
    expect(setQuantity(items, 'prod-01-v2', 99)[0]!.quantity).toBe(MAX_QUANTITY);
  });

  it('removes a line', () => {
    const items = removeItem(addItem(addItem([], 'a'), 'b'), 'a');
    expect(items.map((i) => i.variantId)).toEqual(['b']);
  });

  it('drops every line the server reported unavailable', () => {
    const items = addItem(addItem(addItem([], 'a'), 'b'), 'c');
    expect(removeItems(items, ['a', 'c', 'zzz']).map((i) => i.variantId)).toEqual(['b']);
  });
});

describe('wishlist logic', () => {
  it('toggles a product id on and off', () => {
    const on = toggleWishlist([], 'prod-01');
    expect(on).toEqual(['prod-01']);
    expect(toggleWishlist(on, 'prod-01')).toEqual([]);
  });

  it('puts the newest first', () => {
    expect(toggleWishlist(['prod-01'], 'prod-02')).toEqual(['prod-02', 'prod-01']);
  });
});
