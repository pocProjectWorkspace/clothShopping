import type { OrderItemRow, OrderRow } from '../db/schema';

export interface CreditLine {
  orderItemId: string;
  variantId: string;
  title: string;
  size: string;
  colour: string;
  quantity: number;
  unitPrice: number;
  unitMrp: number;
  taxRateBp: number;
  /** Tax included in this line, the returned units' share of the order line's tax. */
  taxAmount: number;
  /** The returned units' share of the order's coupon discount. */
  couponShare: number;
}

export interface Credit {
  lines: CreditLine[];
  subtotal: number;
  couponDiscount: number;
  taxTotal: number;
  /** What the shopper gets back: the lines less their share of the coupon. Delivery is not refunded. */
  total: number;
}

/**
 * Money owed for returned units. Each unit is worth what was paid for it, less the coupon the
 * order enjoyed in proportion, so a partial return never refunds more than the order cost.
 * Integers throughout; rounding happens once per line.
 */
export function creditFor(
  order: Pick<OrderRow, 'couponDiscount'> & { items: OrderItemRow[] },
  returned: { orderItemId: string; quantity: number }[],
): Credit {
  const orderValue = order.items.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0);
  const lines: CreditLine[] = [];
  for (const r of returned) {
    if (r.quantity <= 0) continue;
    const item = order.items.find((i) => i.id === r.orderItemId);
    if (!item) throw new RangeError(`order item ${r.orderItemId} is not on this order`);
    const value = item.unitPrice * r.quantity;
    lines.push({
      orderItemId: item.id,
      variantId: item.variantId,
      title: item.titleSnapshot,
      size: item.size,
      colour: item.colour,
      quantity: r.quantity,
      unitPrice: item.unitPrice,
      unitMrp: item.unitMrp,
      taxRateBp: item.taxRateBp,
      taxAmount: Math.round((item.taxAmount * r.quantity) / item.quantity),
      couponShare: orderValue > 0 ? Math.round((order.couponDiscount * value) / orderValue) : 0,
    });
  }
  const subtotal = lines.reduce((s, l) => s + l.unitPrice * l.quantity, 0);
  const couponDiscount = lines.reduce((s, l) => s + l.couponShare, 0);
  return {
    lines,
    subtotal,
    couponDiscount,
    taxTotal: lines.reduce((s, l) => s + l.taxAmount, 0),
    total: subtotal - couponDiscount,
  };
}
