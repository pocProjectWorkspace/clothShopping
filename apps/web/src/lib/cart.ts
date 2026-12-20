'use client';

import type { PricedCart } from '@kapda/catalog';
import { useEffect, useState } from 'react';

import { ApiError, apiFetch } from './api';
import type { BagItem } from '@/store/bag.logic';

export type CartState =
  | { status: 'idle' }
  | { status: 'loading'; cart: PricedCart | null }
  | { status: 'ready'; cart: PricedCart }
  | { status: 'error' };

/**
 * Prices the device's bag on the server (POST /cart/price) whenever items or the coupon change.
 * Lines the server reports unavailable are handed back so the store can drop them.
 */
export function usePricedCart(
  items: readonly BagItem[],
  couponCode: string | null,
  enabled: boolean,
  onUnavailable: (variantIds: string[]) => void,
): CartState {
  const [state, setState] = useState<CartState>({ status: 'idle' });
  const key = JSON.stringify({ items, couponCode });

  useEffect(() => {
    if (!enabled) return;
    if (items.length === 0) {
      setState({ status: 'idle' });
      return;
    }
    const controller = new AbortController();
    setState((prev) => ({
      status: 'loading',
      cart: prev.status === 'ready' || prev.status === 'loading' ? prev.cart : null,
    }));
    apiFetch<PricedCart>('/v1/cart/price', {
      method: 'POST',
      body: { items, ...(couponCode ? { couponCode } : {}) },
      signal: controller.signal,
    })
      .then((cart) => setState({ status: 'ready', cart }))
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        const unavailable =
          err instanceof ApiError && err.status === 422 && Array.isArray(err.body['unavailable'])
            ? (err.body['unavailable'] as string[])
            : null;
        if (unavailable && unavailable.length > 0) onUnavailable(unavailable);
        else setState({ status: 'error' });
      });
    return () => controller.abort();
    // `key` stands in for items and couponCode, which are new objects on every store update.
  }, [enabled, key]);

  return state;
}
