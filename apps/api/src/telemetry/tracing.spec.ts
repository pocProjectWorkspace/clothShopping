import { describe, expect, it } from 'vitest';

import { telemetrySettings } from './tracing';

describe('telemetrySettings', () => {
  it('stays off without an OTLP endpoint and tags the resource with environment and market', () => {
    expect(telemetrySettings({})).toEqual({ enabled: false });
    expect(
      telemetrySettings({
        OTEL_EXPORTER_OTLP_ENDPOINT: 'http://localhost:4318/',
        NODE_ENV: 'production',
        MARKET_DEFAULT: 'AE',
      }),
    ).toEqual({
      enabled: true,
      endpoint: 'http://localhost:4318',
      serviceName: 'kapda-api',
      attributes: { 'deployment.environment.name': 'production', 'kapda.market': 'AE' },
    });
    expect(telemetrySettings({ OTEL_EXPORTER_OTLP_ENDPOINT: 'not a url' })).toEqual({
      enabled: false,
    });
  });
});
