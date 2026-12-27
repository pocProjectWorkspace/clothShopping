import type { OrderStatus } from '../db/schema';

export type MetricName =
  'order_placed' | 'order_cancelled' | 'payment_captured' | 'payment_failed' | 'queue_backlog';

export interface MetricLogger {
  info(obj: Record<string, unknown>): void;
}

/**
 * Business figures leave the API as structured log lines (`metric`, `value`, attributes) and
 * CloudWatch metric filters turn them into metrics and alarms (T6.6). The API never talks to a
 * metrics backend, so the same code runs locally, in tests and in every environment.
 */
export class MetricsService {
  constructor(private readonly logger: MetricLogger) {}

  count(metric: MetricName, attributes: Record<string, string | number> = {}, value = 1): void {
    this.logger.info({ metric, value, ...attributes, msg: 'metric' });
  }
}

/** Which metric an order status change counts for, if any. */
export function orderMetricFor(from: OrderStatus | null, to: OrderStatus): MetricName | null {
  if (from === null) return 'order_placed';
  if (to === 'cancelled') return 'order_cancelled';
  return null;
}
