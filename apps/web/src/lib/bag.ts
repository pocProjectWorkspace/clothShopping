'use client';

import type { CartView, PricedCart } from '@kapda/catalog';
import { useCallback, useEffect } from 'react';

import { useAccountCartStore } from '@/store/account-cart';
import { bagCount, useBagStore } from '@/store/bag';

import { quantityAfterAdd } from './account-bag.logic';
import { authedFetch, useSession } from './auth';
import { usePricedCart } from './cart';
import { useHydrated } from './hydration';

export type BagStatus = 'loading' | 'empty' | 'ready' | 'error';

export interface Bag {
  status: BagStatus;
  /** Priced by the server, whichever side holds the items. */
  cart: PricedCart | null;
  count: number;
  busy: boolean;
  add: (variantId: string) => void;
  setQuantity: (variantId: string, quantity: number) => void;
  remove: (variantId: string) => void;
  applyCoupon: (code: string) => void;
  removeCoupon: () => void;
}

let loading: Promise<void> | null = null;

/**
 * Loads the account cart once per sign-in. If this device still has a guest bag, it is merged
 * into the account first (CART-2) and then cleared, so items are never counted twice. The sign-in
 * form awaits this before it navigates, so a page load cannot interrupt the merge; the bag id
 * makes a repeated merge harmless anyway.
 */
export function syncAccountCart(): Promise<void> {
  loading ??= (async () => {
    const store = useAccountCartStore.getState();
    store.start();
    try {
      const local = useBagStore.getState();
      let cart: CartView;
      if (local.items.length > 0 || local.couponCode) {
        cart = await authedFetch<CartView>('/v1/cart/merge', {
          method: 'POST',
          body: {
            ...(local.id ? { bagId: local.id } : {}),
            items: local.items,
            ...(local.couponCode ? { couponCode: local.couponCode } : {}),
          },
        });
        local.clear();
      } else {
        cart = await authedFetch<CartView>('/v1/cart');
      }
      useAccountCartStore.getState().receive(cart);
    } catch {
      useAccountCartStore.getState().fail();
    } finally {
      loading = null;
    }
  })();
  return loading;
}

async function change(path: string, body: unknown): Promise<void> {
  const store = useAccountCartStore.getState();
  store.setBusy(true);
  try {
    store.receive(await authedFetch<CartView>(path, { method: 'PUT', body }));
  } catch {
    useAccountCartStore.getState().fail();
  }
}

/**
 * The shopper's bag. Guests keep items on the device and price them with POST /cart/price;
 * signed-in shoppers read and write the cart on their account. Screens see one shape.
 */
export function useBag(): Bag {
  const hydrated = useHydrated();
  const session = useSession();
  const signedIn = session.status === 'signed_in';

  const local = useBagStore();
  const account = useAccountCartStore();
  const removeMany = local.removeMany;
  const guestPriced = usePricedCart(
    local.items,
    local.couponCode,
    hydrated && session.status === 'guest',
    removeMany,
  );

  useEffect(() => {
    if (signedIn && account.status === 'idle') void syncAccountCart();
  }, [signedIn, account.status]);

  const add = useCallback(
    (variantId: string) => {
      if (!signedIn) return local.add(variantId);
      const lines = useAccountCartStore.getState().cart?.lines ?? [];
      void change(`/v1/cart/items/${variantId}`, { quantity: quantityAfterAdd(lines, variantId) });
    },
    [signedIn, local.add],
  );
  const setQuantity = useCallback(
    (variantId: string, quantity: number) => {
      if (!signedIn) return local.setQuantity(variantId, quantity);
      void change(`/v1/cart/items/${variantId}`, { quantity: Math.max(0, quantity) });
    },
    [signedIn, local.setQuantity],
  );
  const remove = useCallback((variantId: string) => setQuantity(variantId, 0), [setQuantity]);
  const applyCoupon = useCallback(
    (code: string) => {
      if (!signedIn) return local.applyCoupon(code);
      void change('/v1/cart/coupon', { code: code.trim().toUpperCase() });
    },
    [signedIn, local.applyCoupon],
  );
  const removeCoupon = useCallback(() => {
    if (!signedIn) return local.removeCoupon();
    void change('/v1/cart/coupon', { code: null });
  }, [signedIn, local.removeCoupon]);

  const actions = { add, setQuantity, remove, applyCoupon, removeCoupon };

  if (!hydrated || session.status === 'unknown') {
    // Until the session is known, show the device bag's count so the header does not flicker.
    return {
      status: 'loading',
      cart: null,
      count: hydrated ? bagCount(local.items) : 0,
      busy: false,
      ...actions,
    };
  }

  if (signedIn) {
    const cart = account.cart;
    // Until the account cart has answered, the device bag (not yet merged) is the best count.
    const count = cart?.totals.itemCount ?? bagCount(local.items);
    if (account.status === 'error')
      return { status: 'error', cart, count, busy: false, ...actions };
    if (!cart) return { status: 'loading', cart: null, count, busy: true, ...actions };
    return {
      status: cart.lines.length === 0 ? 'empty' : 'ready',
      cart,
      count,
      busy: account.busy,
      ...actions,
    };
  }

  const count = bagCount(local.items);
  if (local.items.length === 0)
    return { status: 'empty', cart: null, count, busy: false, ...actions };
  if (guestPriced.status === 'ready' || (guestPriced.status === 'loading' && guestPriced.cart)) {
    return {
      status: 'ready',
      cart: guestPriced.cart,
      count,
      busy: guestPriced.status === 'loading',
      ...actions,
    };
  }
  if (guestPriced.status === 'error')
    return { status: 'error', cart: null, count, busy: false, ...actions };
  return { status: 'loading', cart: null, count, busy: true, ...actions };
}
