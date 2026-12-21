import { describe, expect, it } from 'vitest';

import {
  InvalidTransitionError,
  ORDER_STATUSES,
  TRANSITIONS,
  assertTransition,
  canTransition,
  isTerminal,
} from './order-status';

describe('order state machine (03-app-flow.md)', () => {
  const allowed: [string, string][] = [
    ['pending_payment', 'placed'],
    ['pending_payment', 'cancelled'],
    ['placed', 'packed'],
    ['placed', 'cancelled'],
    ['packed', 'cancelled'],
    ['packed', 'shipped'],
    ['shipped', 'delivered'],
    ['shipped', 'rto'],
    ['delivered', 'return_requested'],
    ['delivered', 'closed'],
    ['return_requested', 'closed'],
  ];

  it('allows exactly the transitions in the diagram', () => {
    for (const [from, to] of allowed)
      expect(canTransition(from, to), `${from} -> ${to}`).toBe(true);
    const listed = Object.entries(TRANSITIONS).flatMap(([from, tos]) =>
      tos.map((to) => [from, to]),
    );
    expect(listed.sort()).toEqual([...allowed].sort());
  });

  it('throws for every other pair, including staying put', () => {
    const allowedSet = new Set(allowed.map(([f, t]) => `${f}>${t}`));
    let disallowed = 0;
    for (const from of ORDER_STATUSES) {
      for (const to of ORDER_STATUSES) {
        if (allowedSet.has(`${from}>${to}`)) continue;
        disallowed += 1;
        expect(() => assertTransition(from, to)).toThrow(InvalidTransitionError);
      }
    }
    expect(disallowed).toBe(ORDER_STATUSES.length ** 2 - allowed.length);
  });

  it('knows the terminal states', () => {
    expect(ORDER_STATUSES.filter(isTerminal)).toEqual(['cancelled', 'rto', 'closed']);
  });
});
