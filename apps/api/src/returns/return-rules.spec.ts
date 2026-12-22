import { describe, expect, it } from 'vitest';

import type { ReturnWithItems } from './return-rules';
import { remainingQuantities, returnableUntil } from './return-rules';

describe('returnableUntil', () => {
  it('ends at the close of the last day of the window', () => {
    const until = returnableUntil(new Date('2026-12-22T10:15:00Z'), 7);
    expect(until.toISOString()).toBe('2026-12-29T23:59:59.999Z');
  });
});

describe('remainingQuantities', () => {
  const ordered = [
    { id: 'a', quantity: 2 },
    { id: 'b', quantity: 1 },
  ];
  const ret = (status: ReturnWithItems['status'], items: [string, number][]): ReturnWithItems =>
    ({
      status,
      items: items.map(([orderItemId, quantity]) => ({ orderItemId, quantity })),
    }) as unknown as ReturnWithItems;

  it('subtracts units already in open or settled returns, but not rejected ones', () => {
    const left = remainingQuantities(ordered, [
      ret('requested', [['a', 1]]),
      ret('rejected', [['b', 1]]),
      ret('refunded', [['a', 1]]),
    ]);
    expect(left.get('a')).toBe(0);
    expect(left.get('b')).toBe(1);
  });

  it('is the ordered quantity when nothing was returned', () => {
    expect([...remainingQuantities(ordered, []).values()]).toEqual([2, 1]);
  });
});
