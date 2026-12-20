export const MAX_QUANTITY = 10;

/** What the device remembers: variant ids and quantities. Prices come from POST /cart/price. */
export interface BagItem {
  variantId: string;
  quantity: number;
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

/** Drops the lines the server reported as unavailable (sold out, switched off or unknown). */
export function removeItems(items: readonly BagItem[], variantIds: readonly string[]): BagItem[] {
  const gone = new Set(variantIds);
  return items.filter((i) => !gone.has(i.variantId));
}

export function toggleWishlist(ids: readonly string[], productId: string): string[] {
  return ids.includes(productId) ? ids.filter((id) => id !== productId) : [productId, ...ids];
}
