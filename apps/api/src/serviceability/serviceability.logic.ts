import type { AddressRules } from '@kapda/catalog';

import type { DeliveryLocation } from '../courier/courier.provider';

export interface LocationQuery {
  postal?: string | undefined;
  region?: string | undefined;
}

export type LocationResolution =
  { ok: true; location: DeliveryLocation } | { ok: false; message: string };

/**
 * Turns the query into a delivery location under the market's address rules: a postal code
 * matching the market pattern where the market uses them, otherwise one of its regions.
 */
export function resolveLocation(rules: AddressRules, query: LocationQuery): LocationResolution {
  if (rules.postalCode.required) {
    const { label, pattern } = rules.postalCode;
    const postal = query.postal?.trim();
    if (!postal) return { ok: false, message: `${label} is required` };
    if (!new RegExp(pattern).test(postal)) return { ok: false, message: `Not a valid ${label}` };
    return { ok: true, location: { postal } };
  }
  const wanted = query.region?.trim().toLowerCase();
  if (!wanted) return { ok: false, message: `${rules.regionLabel} is required` };
  const region = rules.regions.find((r) => r.toLowerCase() === wanted);
  if (!region) return { ok: false, message: `Unknown ${rules.regionLabel.toLowerCase()}` };
  return { ok: true, location: { region } };
}

/** Calendar dates `min` and `max` days from today (UTC), as YYYY-MM-DD. */
export function deliveryWindow(
  now: Date,
  etaDays: { min: number; max: number },
): { from: string; to: string } {
  const day = (offset: number) => {
    const d = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offset),
    );
    return d.toISOString().slice(0, 10);
  };
  return { from: day(etaDays.min), to: day(etaDays.max) };
}
