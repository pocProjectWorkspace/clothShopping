import { describe, expect, it } from 'vitest';

import { resolveMarketCode } from './market-resolver';

const hosts = { 'kapda.in': 'IN', 'kapda.ae': 'AE' } as const;

describe('resolveMarketCode', () => {
  it('uses the deployment default when host and header say nothing', () => {
    expect(resolveMarketCode({ host: 'localhost:4000', hosts, fallback: 'IN' })).toEqual({
      ok: true,
      code: 'IN',
      source: 'default',
    });
  });

  it('reads the header on an unmapped host, case-insensitively', () => {
    expect(resolveMarketCode({ host: 'localhost', header: 'ae', hosts, fallback: 'IN' })).toEqual({
      ok: true,
      code: 'AE',
      source: 'header',
    });
  });

  it('maps a configured host, its subdomains and ports', () => {
    for (const host of ['kapda.ae', 'www.kapda.ae', 'api.kapda.ae:4000', 'KAPDA.AE']) {
      expect(resolveMarketCode({ host, hosts, fallback: 'IN' })).toMatchObject({ code: 'AE' });
    }
  });

  it('does not match a look-alike domain', () => {
    expect(resolveMarketCode({ host: 'notkapda.ae', hosts, fallback: 'IN' })).toMatchObject({
      source: 'default',
    });
  });

  it('lets the host win over a conflicting header', () => {
    expect(
      resolveMarketCode({ host: 'kapda.ae', header: 'IN', hosts, fallback: 'IN' }),
    ).toMatchObject({ code: 'AE', source: 'host' });
  });

  it('rejects an unknown header value', () => {
    expect(resolveMarketCode({ host: 'localhost', header: 'US', hosts, fallback: 'IN' })).toEqual({
      ok: false,
      raw: 'US',
    });
  });
});
