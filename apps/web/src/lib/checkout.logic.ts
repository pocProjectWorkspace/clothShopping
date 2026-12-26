import { t } from '@kapda/catalog';
import type { MessageKey, OnlinePaymentMethod } from '@kapda/catalog';
import type { OrderAddressView, ServiceabilityView } from '@kapda/catalog';

/** One line for an address card: street, area, city and the postal code when the market has one. */
/** "UPI, cards, net banking, wallets and EMI": the market's online methods as a sentence. */
export function onlinePaymentHint(methods: readonly OnlinePaymentMethod[]): string {
  const labels = methods.map((m) => t(`payment.method.${m}` as MessageKey));
  if (labels.length === 0) return '';
  const first = labels[0]!;
  labels[0] = first.charAt(0).toUpperCase() + first.slice(1);
  if (labels.length === 1) return labels[0]!;
  return t('list.and', { head: labels.slice(0, -1).join(', '), last: labels[labels.length - 1]! });
}

export function addressSummary(a: OrderAddressView): string {
  return [a.line1, a.line2, a.area, `${a.city}, ${a.region}`, a.postalCode]
    .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
    .join(', ');
}

export type CodState =
  { ok: true } | { ok: false; reason: 'location' | 'limit'; max: number | null };

/** Whether cash on delivery can be offered, from the server's serviceability answer and the total. */
export function codState(place: ServiceabilityView | null, total: number): CodState {
  if (!place || !place.codAvailable) return { ok: false, reason: 'location', max: null };
  if (place.codMaxOrderValue !== null && total > place.codMaxOrderValue) {
    return { ok: false, reason: 'limit', max: place.codMaxOrderValue };
  }
  return { ok: true };
}

/** Only same-site paths may be used as a post-login destination. */
export function safeNextPath(raw: string | undefined, fallback = '/account'): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return fallback;
  return raw;
}

/** How long the pay page keeps asking the API whether the order was placed. */
export const PAY_POLL_INTERVAL_MS = 1500;
export const PAY_POLL_LIMIT_MS = 90_000;
