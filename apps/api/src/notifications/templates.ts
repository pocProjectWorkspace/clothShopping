import { formatMoney, t } from '@kapda/catalog';
import type { Currency, MessageKey } from '@kapda/catalog';

import type { NotificationPayload, OrderStatus } from '../db/schema';

/** Order statuses the shopper hears about. `pending_payment` and `closed` are silent. */
export const NOTIFIED_STATUSES = [
  'placed',
  'packed',
  'shipped',
  'delivered',
  'cancelled',
  'rto',
  'return_requested',
] as const satisfies readonly OrderStatus[];
export type NotifiedStatus = (typeof NOTIFIED_STATUSES)[number];

export function templateFor(status: OrderStatus): `notify.${NotifiedStatus}` | null {
  return (NOTIFIED_STATUSES as readonly string[]).includes(status)
    ? `notify.${status as NotifiedStatus}`
    : null;
}

export interface RenderedNotification {
  /** Email subject and push title. */
  title: string;
  /** SMS, WhatsApp, push and email body. */
  body: string;
}

/**
 * Fills the `en` templates for one notification. `amount` and `currency` in the payload are
 * formatted here so the stored payload stays in minor units.
 */
export function renderNotification(
  template: string,
  payload: NotificationPayload,
): RenderedNotification {
  const params: Record<string, string | number> = { brand: t('brand.name'), ...payload };
  if (typeof payload['amount'] === 'number' && typeof payload['currency'] === 'string') {
    params['amount'] = formatMoney(payload['amount'], payload['currency'] as Currency);
  }
  return {
    title: t(`${template}.title` as MessageKey, params),
    body: t(`${template}.body` as MessageKey, params),
  };
}
