'use client';

import type {
  OrderAddressView,
  OrderView,
  PaymentIntentView,
  ServiceabilityView,
} from '@kapda/catalog';

import { apiFetch } from './api';
import { authedFetch } from './auth';

export interface SavedAddress extends OrderAddressView {
  id: string;
  isDefault: boolean;
}

export const fetchAddresses = async () =>
  (await authedFetch<{ items: SavedAddress[] }>('/v1/me/addresses')).items;

export const createAddress = (body: Record<string, unknown>) =>
  authedFetch<SavedAddress>('/v1/me/addresses', { method: 'POST', body });

/** Asks the API whether we deliver to the address and when; the market decides which key counts. */
export function fetchServiceability(address: OrderAddressView): Promise<ServiceabilityView> {
  const query = address.postalCode ? { postal: address.postalCode } : { region: address.region };
  return apiFetch<ServiceabilityView>('/v1/serviceability', { query });
}

export function placeOrder(
  body: { addressId: string; paymentMethod: 'cod' | 'online' },
  idempotencyKey: string,
): Promise<OrderView> {
  return authedFetch<OrderView>('/v1/orders', {
    method: 'POST',
    body,
    headers: { 'Idempotency-Key': idempotencyKey },
  });
}

export const fetchOrder = (id: string) => authedFetch<OrderView>(`/v1/orders/${id}`);

export const startPayment = (orderId: string) =>
  authedFetch<PaymentIntentView>(`/v1/orders/${orderId}/pay`, { method: 'POST', body: {} });

/** The fake gateway has no hosted page; this dev route sends the capture webhook for it. */
export const captureFakePayment = (providerOrderId: string) =>
  apiFetch<unknown>(`/v1/dev/payments/${providerOrderId}/capture`, { method: 'POST', body: {} });
