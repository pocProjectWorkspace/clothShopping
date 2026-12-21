import type { DeliveryLocation } from '../courier/courier.provider';

/**
 * Whether a market rule switches cash on delivery off for a location. Entries are postal
 * prefixes (digits: `744` covers every 744xxx PIN) or region and area names, compared without
 * case. The courier's own answer is checked separately.
 */
export function isCodExcluded(excluded: readonly string[], location: DeliveryLocation): boolean {
  const key = ('postal' in location ? location.postal : location.region).trim().toLowerCase();
  return excluded.some((entry) => {
    const rule = entry.trim().toLowerCase();
    if (!rule) return false;
    return /^\d+$/.test(rule) ? key.startsWith(rule) : key === rule;
  });
}

/** True when the order is worth more than the market allows to be collected at the door. */
export function codLimitExceeded(maxOrderValue: number | null, total: number): boolean {
  return maxOrderValue !== null && total > maxOrderValue;
}
