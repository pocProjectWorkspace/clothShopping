import { isMarketCode } from '@kapda/catalog';
import type { MarketCode } from '@kapda/catalog';

export type MarketResolution =
  | { ok: true; code: MarketCode; source: 'host' | 'header' | 'default' }
  | { ok: false; raw: string };

/**
 * Pure market resolution: a configured host (or any of its subdomains) wins; otherwise the
 * X-Market header; otherwise the deployment default. An unknown header value is an error.
 */
export function resolveMarketCode(input: {
  host?: string | undefined;
  header?: string | undefined;
  hosts: Readonly<Record<string, MarketCode>>;
  fallback: MarketCode;
}): MarketResolution {
  const hostname = (input.host ?? '').split(':')[0]!.trim().toLowerCase();
  if (hostname) {
    for (const [domain, code] of Object.entries(input.hosts)) {
      const d = domain.toLowerCase();
      if (hostname === d || hostname.endsWith(`.${d}`)) return { ok: true, code, source: 'host' };
    }
  }
  const raw = input.header?.trim();
  if (raw) {
    const upper = raw.toUpperCase();
    return isMarketCode(upper) ? { ok: true, code: upper, source: 'header' } : { ok: false, raw };
  }
  return { ok: true, code: input.fallback, source: 'default' };
}
