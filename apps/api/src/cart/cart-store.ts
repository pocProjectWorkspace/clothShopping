import { Inject, Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import type Redis from 'ioredis';

import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/db.module';
import { cartItems, carts } from '../db/schema';
import { REDIS } from '../redis/redis.module';
import type { CartLineInput } from './cart-merge';

export interface StoredCart {
  items: CartLineInput[];
  couponCode: string | null;
}

const EMPTY: StoredCart = { items: [], couponCode: null };
const HOT_TTL_SECONDS = 7 * 24 * 60 * 60;
const MERGE_MARK_TTL_SECONDS = 30 * 24 * 60 * 60;

/**
 * Where a shopper's cart lives: Postgres is the source of truth and Redis holds a hot copy that
 * is read first and rewritten after every change. Losing Redis loses nothing.
 */
@Injectable()
export class CartStore {
  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async get(userId: string): Promise<StoredCart> {
    const hot = await this.redis.get(hotKey(userId));
    if (hot) return JSON.parse(hot) as StoredCart;
    const cold = await this.read(userId);
    await this.warm(userId, cold);
    return cold;
  }

  /** Replaces the whole cart in one transaction, then refreshes the hot copy. */
  async save(userId: string, cart: StoredCart): Promise<StoredCart> {
    const clean: StoredCart = {
      items: cart.items.filter((i) => i.quantity > 0),
      couponCode: cart.couponCode,
    };
    await this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(carts)
        .values({ userId, couponCode: clean.couponCode })
        .onConflictDoUpdate({
          target: carts.userId,
          set: { couponCode: clean.couponCode, updatedAt: new Date() },
        })
        .returning({ id: carts.id });
      await tx.delete(cartItems).where(eq(cartItems.cartId, row!.id));
      if (clean.items.length > 0) {
        await tx.insert(cartItems).values(clean.items.map((i) => ({ cartId: row!.id, ...i })));
      }
    });
    await this.warm(userId, clean);
    return clean;
  }

  /**
   * Claims a device bag for this account. False when the same bag was merged before, so a
   * retried or interrupted merge never adds the items twice.
   */
  async claimMerge(userId: string, bagId: string): Promise<boolean> {
    const set = await this.redis.set(
      mergeKey(userId, bagId),
      '1',
      'EX',
      MERGE_MARK_TTL_SECONDS,
      'NX',
    );
    return set === 'OK';
  }

  async releaseMerge(userId: string, bagId: string): Promise<void> {
    await this.redis.del(mergeKey(userId, bagId));
  }

  private async read(userId: string): Promise<StoredCart> {
    const [cart] = await this.db
      .select({ id: carts.id, couponCode: carts.couponCode })
      .from(carts)
      .where(eq(carts.userId, userId));
    if (!cart) return EMPTY;
    const rows = await this.db
      .select({ variantId: cartItems.variantId, quantity: cartItems.quantity })
      .from(cartItems)
      .where(eq(cartItems.cartId, cart.id));
    return { items: rows, couponCode: cart.couponCode };
  }

  private async warm(userId: string, cart: StoredCart): Promise<void> {
    await this.redis.set(hotKey(userId), JSON.stringify(cart), 'EX', HOT_TTL_SECONDS);
  }
}

export function hotKey(userId: string): string {
  return `cart:${userId}`;
}

function mergeKey(userId: string, bagId: string): string {
  return `cart:${userId}:merged:${bagId}`;
}
