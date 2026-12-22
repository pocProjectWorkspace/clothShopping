import type { OrderView } from '@kapda/catalog';
import { describe, expect, it } from 'vitest';

import { remainingToReturn, timelineFor } from './orders.logic';

describe('timelineFor', () => {
  it('marks the happy path up to the current status', () => {
    expect(timelineFor('shipped').map((s) => `${s.key}:${s.state}`)).toEqual([
      'placed:done',
      'packed:done',
      'shipped:current',
      'delivered:upcoming',
    ]);
  });

  it('ends a cancelled order with one terminal step', () => {
    expect(timelineFor('cancelled')).toEqual([
      { key: 'placed', state: 'done' },
      { key: 'cancelled', state: 'current' },
    ]);
  });

  it('puts a return after delivery', () => {
    const steps = timelineFor('return_requested');
    expect(steps.at(-2)).toEqual({ key: 'delivered', state: 'done' });
    expect(steps.at(-1)).toEqual({ key: 'return_requested', state: 'current' });
  });

  it('starts an unpaid order at awaiting payment', () => {
    expect(timelineFor('pending_payment')[0]).toEqual({ key: 'pending_payment', state: 'current' });
  });
});

describe('remainingToReturn', () => {
  it('subtracts units already in open or settled returns, not rejected ones', () => {
    const order = {
      items: [
        { id: 'a', quantity: 3 },
        { id: 'b', quantity: 1 },
      ],
      returns: [
        { status: 'requested', items: [{ orderItemId: 'a', quantity: 1 }] },
        { status: 'rejected', items: [{ orderItemId: 'b', quantity: 1 }] },
      ],
    } as unknown as OrderView;
    expect([...remainingToReturn(order)]).toEqual([
      ['a', 2],
      ['b', 1],
    ]);
  });
});
