import type { CouponRule, Currency, MarketConfig } from './types.js';

/** The market values pricing needs. Both the shared config and the markets table row satisfy it. */
export type PricingMarket = Pick<
  MarketConfig,
  'currency' | 'deliveryFee' | 'freeDeliveryThreshold'
>;

export interface BagLine {
  unitPrice: number;
  unitMrp: number;
  quantity: number;
}

export interface BagTotals {
  currency: Currency;
  itemCount: number;
  totalMrp: number;
  subtotal: number;
  productDiscount: number;
  couponDiscount: number;
  couponApplied: boolean;
  deliveryFee: number;
  total: number;
  savings: number;
}

function assertQuantity(quantity: number): void {
  if (!Number.isInteger(quantity) || quantity < 1) {
    throw new RangeError(`Quantity must be a positive integer, got ${quantity}`);
  }
}

/** Whole-percent discount of price against MRP, rounded to nearest; 0 when not cheaper. */
export function discountPercent(price: number, mrp: number): number {
  if (mrp <= 0 || price >= mrp) return 0;
  return Math.round(((mrp - price) * 100) / mrp);
}

export function lineTotal(unitPrice: number, quantity: number): number {
  assertQuantity(quantity);
  return unitPrice * quantity;
}

function couponDiscountFor(coupon: CouponRule | undefined, subtotal: number): number {
  if (!coupon || subtotal <= 0 || subtotal < coupon.minOrder) return 0;
  let discount =
    coupon.kind === 'flat' ? coupon.value : Math.floor((subtotal * coupon.value) / 100);
  if (coupon.maxDiscount !== undefined) discount = Math.min(discount, coupon.maxDiscount);
  return Math.min(discount, subtotal);
}

/** Prices a bag from server-known unit prices. Clients never supply prices. */
export function priceBag(input: {
  lines: BagLine[];
  market: PricingMarket;
  coupon?: CouponRule;
}): BagTotals {
  let itemCount = 0;
  let totalMrp = 0;
  let subtotal = 0;
  for (const line of input.lines) {
    itemCount += line.quantity;
    totalMrp += lineTotal(line.unitMrp, line.quantity);
    subtotal += lineTotal(line.unitPrice, line.quantity);
  }
  const couponDiscount = couponDiscountFor(input.coupon, subtotal);
  const afterCoupon = subtotal - couponDiscount;
  const deliveryFee =
    itemCount === 0 || afterCoupon >= input.market.freeDeliveryThreshold
      ? 0
      : input.market.deliveryFee;
  return {
    currency: input.market.currency,
    itemCount,
    totalMrp,
    subtotal,
    productDiscount: totalMrp - subtotal,
    couponDiscount,
    couponApplied: couponDiscount > 0,
    deliveryFee,
    total: afterCoupon + deliveryFee,
    savings: totalMrp - subtotal + couponDiscount,
  };
}
