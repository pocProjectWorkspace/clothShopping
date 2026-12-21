/** Most units of one variant in a cart. Mirrors the device bag's cap. */
export const MAX_LINE_QUANTITY = 10;

export interface CartLineInput {
  variantId: string;
  quantity: number;
}

/**
 * Adds a guest bag to an account cart. Quantities add up and stop at the cap; duplicate guest
 * lines collapse; lines without a positive quantity are ignored. Order: account lines first,
 * then new guest lines as they came.
 */
export function mergeItems(
  current: readonly CartLineInput[],
  guest: readonly CartLineInput[],
): CartLineInput[] {
  const merged = new Map<string, number>();
  for (const line of current) merged.set(line.variantId, line.quantity);
  for (const line of guest) {
    if (line.quantity <= 0) continue;
    const next = (merged.get(line.variantId) ?? 0) + line.quantity;
    merged.set(line.variantId, Math.min(MAX_LINE_QUANTITY, next));
  }
  return [...merged].map(([variantId, quantity]) => ({ variantId, quantity }));
}
