import { Injectable } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';

import { OrdersService } from '../orders/orders.service';
import { MetricsService, orderMetricFor } from './metrics.service';

/** Counts orders as they are placed and cancelled (docs/07 7.5: orders per minute alert). */
@Injectable()
export class OrderMetrics implements OnModuleInit {
  constructor(
    private readonly orders: OrdersService,
    private readonly metrics: MetricsService,
  ) {}

  onModuleInit(): void {
    this.orders.onTransition(async ({ order, from, to }) => {
      const metric = orderMetricFor(from, to);
      if (!metric) return;
      this.metrics.count(metric, {
        market: order.market.trim(),
        paymentMethod: order.paymentMethod,
      });
    });
  }
}
