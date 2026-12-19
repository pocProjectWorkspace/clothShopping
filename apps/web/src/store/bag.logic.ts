import { demoProducts } from '@kapda/catalog';
import type { MarketCode, MediaItem } from '@kapda/catalog';

export const MAX_QUANTITY = 10;

export interface BagItem {
  variantId: string;
  quantity: number;
}

export interface ResolvedLine extends BagItem {
  productId: string;
  productSlug: string;
  title: string;
  size: string;
  colour: string;
  unitPrice: number;
  unitMrp: number;
  image: MediaItem;
}

function clamp(quantity: number): number {
  return Math.min(MAX_QUANTITY, Math.max(0, Math.trunc(quantity)));
}

export function addItem(items: readonly BagItem[], variantId: string): BagItem[] {
  const existing = items.find((i) => i.variantId === variantId);
  if (!existing) return [...items, { variantId, quantity: 1 }];
  return setQuantity(items, variantId, existing.quantity + 1);
}

export function setQuantity(
  items: readonly BagItem[],
  variantId: string,
  quantity: number,
): BagItem[] {
  const next = clamp(quantity);
  if (next === 0) return removeItem(items, variantId);
  return items.map((i) => (i.variantId === variantId ? { ...i, quantity: next } : i));
}

export function removeItem(items: readonly BagItem[], variantId: string): BagItem[] {
  return items.filter((i) => i.variantId !== variantId);
}

export function toggleWishlist(ids: readonly string[], productId: string): string[] {
  return ids.includes(productId) ? ids.filter((id) => id !== productId) : [productId, ...ids];
}

/**
 * Resolves bag items against the catalogue for display and pricing.
 * Phase 0 reads demo data; T2.9 swaps this for POST /v1/cart/price.
 */
export function bagLines(items: readonly BagItem[], market: MarketCode): ResolvedLine[] {
  const lines: ResolvedLine[] = [];
  for (const item of items) {
    for (const product of demoProducts) {
      const variant = product.variants.find((v) => v.id === item.variantId);
      if (!variant || !product.markets[market].active || !product.media[0]) continue;
      lines.push({
        ...item,
        productId: product.id,
        productSlug: product.slug,
        title: product.title,
        size: variant.size,
        colour: variant.colour,
        unitPrice: variant.prices[market].amount,
        unitMrp: variant.prices[market].mrp,
        image: product.media[0],
      });
    }
  }
  return lines;
}
