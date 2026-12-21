import { MAX_QUANTITY } from '../store/bag.logic';

/** Quantity to send for a variant after one more "add to bag" against a server cart. */
export function quantityAfterAdd(
  lines: readonly { variantId: string; quantity: number }[],
  variantId: string,
): number {
  const current = lines.find((l) => l.variantId === variantId)?.quantity ?? 0;
  return Math.min(MAX_QUANTITY, current + 1);
}
