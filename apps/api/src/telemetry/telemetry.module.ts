import { Global, Module } from '@nestjs/common';
import type * as SentryNode from '@sentry/node';
import { PinoLogger } from 'nestjs-pino';

import { APP_CONFIG } from '../config/config';
import type { AppConfig } from '../config/config';
import { OrdersModule } from '../orders/orders.module';
import { ERROR_SINK, ErrorReporter } from './error-reporter';
import type { ErrorSink } from './error-reporter';
import { MetricsService } from './metrics.service';
import { OrderMetrics } from './order-metrics';
import { QueueBacklogReporter } from './queue-backlog.reporter';

/** Sentry receives unhandled errors once a DSN is configured; `startTelemetry` initialised it. */
export function buildErrorSink(config: AppConfig): ErrorSink | null {
  if (!config.telemetry.sentryDsn) return null;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const Sentry = require('@sentry/node') as typeof SentryNode;
  return {
    captureException: (error, context) => {
      Sentry.captureException(error, { extra: context });
    },
  };
}

@Global()
@Module({
  imports: [OrdersModule],
  providers: [
    {
      provide: MetricsService,
      inject: [PinoLogger],
      useFactory: (logger: PinoLogger) => {
        logger.setContext('metrics');
        return new MetricsService({ info: (obj) => logger.info(obj) });
      },
    },
    { provide: ERROR_SINK, inject: [APP_CONFIG], useFactory: buildErrorSink },
    ErrorReporter,
    OrderMetrics,
    QueueBacklogReporter,
  ],
  exports: [MetricsService, ErrorReporter],
})
export class TelemetryModule {}
