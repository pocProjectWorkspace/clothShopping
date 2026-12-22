'use client';

import type { OrderView, ProductDetailView, ReturnView } from '@kapda/catalog';

import { ApiError, apiFetch, apiUrl } from './api';
import { authedFetch } from './auth';
import { marketCode } from './market';
import { useSessionStore } from '@/store/session';

export const fetchOrders = async () =>
  (await authedFetch<{ items: OrderView[] }>('/v1/orders')).items;

export const cancelOrder = (orderId: string) =>
  authedFetch<OrderView>(`/v1/orders/${orderId}/cancel`, { method: 'POST', body: {} });

export interface ReturnRequestBody {
  kind: 'return' | 'exchange';
  reason: ReturnView['reason'];
  note?: string;
  photos: string[];
  items: { orderItemId: string; quantity: number; replacementVariantId?: string }[];
}

export const requestReturn = (orderId: string, body: ReturnRequestBody) =>
  authedFetch<ReturnView>(`/v1/orders/${orderId}/returns`, { method: 'POST', body });

export const fetchProduct = (slug: string) => apiFetch<ProductDetailView>(`/v1/products/${slug}`);

/** The photo bytes are the body; the API answers with the key to put in the return request. */
export async function uploadReturnPhoto(orderId: string, file: File): Promise<string> {
  const token = useSessionStore.getState().accessToken;
  if (!token)
    throw new ApiError(401, { statusCode: 401, error: 'Unauthorized', message: 'Sign in' });
  const res = await fetch(apiUrl(`/v1/orders/${orderId}/returns/photos`), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': file.type || 'image/jpeg',
      'X-Market': marketCode,
    },
    body: file,
  });
  if (!res.ok) {
    throw new ApiError(res.status, {
      statusCode: res.status,
      error: res.statusText,
      message: res.statusText,
    });
  }
  return ((await res.json()) as { key: string }).key;
}
