import { describe, expect, it } from 'vitest';

import { MetricsService, orderMetricFor } from './metrics.service';

describe('MetricsService', () => {
  it('writes one structured line per count with the metric name, a value and its attributes', () => {
    const lines: unknown[] = [];
    const metrics = new MetricsService({ info: (obj: unknown) => lines.push(obj) });
    metrics.count('order_placed', { market: 'IN', paymentMethod: 'cod' });
    metrics.count('queue_backlog', { queue: 'payments' }, 12);
    expect(lines).toEqual([
      { metric: 'order_placed', value: 1, market: 'IN', paymentMethod: 'cod', msg: 'metric' },
      { metric: 'queue_backlog', value: 12, queue: 'payments', msg: 'metric' },
    ]);
  });
});

describe('orderMetricFor', () => {
  it('names a metric for a new order and a cancellation only', () => {
    expect(orderMetricFor(null, 'placed')).toBe('order_placed');
    expect(orderMetricFor(null, 'pending_payment')).toBe('order_placed');
    expect(orderMetricFor('placed', 'cancelled')).toBe('order_cancelled');
    expect(orderMetricFor('placed', 'packed')).toBeNull();
    expect(orderMetricFor('pending_payment', 'placed')).toBeNull();
  });
});
