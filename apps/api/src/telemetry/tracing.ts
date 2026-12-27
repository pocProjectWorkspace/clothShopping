import type * as AutoInstrumentations from '@opentelemetry/auto-instrumentations-node';
import type * as OtlpHttp from '@opentelemetry/exporter-trace-otlp-http';
import type * as OtelResources from '@opentelemetry/resources';
import type * as OtelSdk from '@opentelemetry/sdk-node';
import type * as SemConv from '@opentelemetry/semantic-conventions';
import type * as SentryNode from '@sentry/node';

import { scrubErrorEvent } from '@kapda/catalog';

export type TelemetrySettings =
  | { enabled: false }
  | {
      enabled: true;
      endpoint: string;
      serviceName: string;
      attributes: Record<string, string>;
    };

/** Reads the OpenTelemetry settings from the environment; off unless an OTLP endpoint is set. */
export function telemetrySettings(env: Record<string, string | undefined>): TelemetrySettings {
  const raw = env['OTEL_EXPORTER_OTLP_ENDPOINT'];
  if (!raw) return { enabled: false };
  let endpoint: string;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return { enabled: false };
    endpoint = raw.replace(/\/$/, '');
  } catch {
    return { enabled: false };
  }
  return {
    enabled: true,
    endpoint,
    serviceName: env['OTEL_SERVICE_NAME'] ?? 'kapda-api',
    attributes: {
      'deployment.environment.name': env['NODE_ENV'] ?? 'development',
      'kapda.market': env['MARKET_DEFAULT'] ?? 'IN',
    },
  };
}

/**
 * Starts tracing and error reporting before anything else is loaded, so the HTTP, Express,
 * Postgres and Redis libraries are instrumented when they are first required (T6.6a). Called
 * from `telemetry/start.ts`, the first import of `main.ts`. Both are no-ops without their
 * setting, which is how tests and local development run.
 */
export function startTelemetry(env: Record<string, string | undefined> = process.env): void {
  const dsn = env['SENTRY_DSN'];
  if (dsn) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Sentry = require('@sentry/node') as typeof SentryNode;
    Sentry.init({
      dsn,
      environment: env['NODE_ENV'] ?? 'development',
      release: env['APP_VERSION'],
      tracesSampleRate: 0,
      // Nothing personal leaves the process: bodies, headers and extras pass the same redaction
      // as the logs.
      beforeSend: (event) => scrubErrorEvent(event),
    });
  }

  const settings = telemetrySettings(env);
  if (!settings.enabled) return;
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { NodeSDK } = require('@opentelemetry/sdk-node') as typeof OtelSdk;
  const { OTLPTraceExporter } =
    require('@opentelemetry/exporter-trace-otlp-http') as typeof OtlpHttp;
  const { getNodeAutoInstrumentations } =
    require('@opentelemetry/auto-instrumentations-node') as typeof AutoInstrumentations;
  const { resourceFromAttributes } = require('@opentelemetry/resources') as typeof OtelResources;
  const { ATTR_SERVICE_NAME } = require('@opentelemetry/semantic-conventions') as typeof SemConv;
  /* eslint-enable @typescript-eslint/no-require-imports */
  const sdk = new NodeSDK({
    resource: resourceFromAttributes({
      [ATTR_SERVICE_NAME]: settings.serviceName,
      ...settings.attributes,
    }),
    traceExporter: new OTLPTraceExporter({ url: `${settings.endpoint}/v1/traces` }),
    instrumentations: [
      getNodeAutoInstrumentations({
        // Every file read would become a span; health checks and static noise add nothing.
        '@opentelemetry/instrumentation-fs': { enabled: false },
        '@opentelemetry/instrumentation-dns': { enabled: false },
        '@opentelemetry/instrumentation-net': { enabled: false },
        '@opentelemetry/instrumentation-http': {
          ignoreIncomingRequestHook: (req) => req.url === '/v1/health',
        },
      }),
    ],
  });
  sdk.start();
  const stop = () => {
    sdk.shutdown().catch(() => undefined);
  };
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
}
