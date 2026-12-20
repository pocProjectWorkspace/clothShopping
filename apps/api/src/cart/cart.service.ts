import { Inject, Injectable, UnprocessableEntityException } from '@nestjs/common';
import { demoCoupons, lineTotal, priceBag } from '@kapda/catalog';
import type { BagLine, BagTotals, CouponRule, MarketCode, MediaItem } from '@kapda/catalog';

import { CATALOGUE_REPOSITORY } from '../catalogue/catalogue.repository';
import type { CatalogueRepository } from '../catalogue/catalogue.repository';
import type { MarketRecord } from '../market/market.types';
import type { PriceCartBody } from './dto/price-cart.body';

export interface PricedLine {
  variantId: string;
  productId: string;
  productSlug: string;
  title: string;
  size: string;
  colour: string;
  quantity: number;
  unitPrice: number;
  unitMrp: number;
  lineTotal: number;
  image: MediaItem;
}

export type CouponOutcome =
  | { code: string; applied: true; discount: number }
  | { code: string; applied: false; reason: 'unknown' }
  | { code: string; applied: false; reason: 'below_min_order'; minOrder: number };

export interface PricedCart {
  market: MarketCode;
  totals: BagTotals;
  lines: PricedLine[];
  coupon: CouponOutcome | null;
}

@Injectable()
export class CartService {
  constructor(@Inject(CATALOGUE_REPOSITORY) private readonly repo: CatalogueRepository) {}

  async price(rules: MarketRecord, body: PriceCartBody): Promise<PricedCart> {
    const market = rules.code;
    const quantities = mergeQuantities(body.items);
    const hits = await this.repo.findVariants([...quantities.keys()]);

    const unavailable = [...quantities.keys()].filter((id) => {
      const hit = hits.get(id);
      return !hit || !hit.product.markets[market].active;
    });
    if (unavailable.length > 0) {
      throw new UnprocessableEntityException({
        statusCode: 422,
        error: 'Unprocessable Entity',
        message: 'Some items are not available in this market',
        unavailable,
      });
    }

    const lines: PricedLine[] = [];
    const bagLines: BagLine[] = [];
    for (const [variantId, quantity] of quantities) {
      const { product, variant } = hits.get(variantId)!;
      const { amount, mrp } = variant.prices[market];
      bagLines.push({ unitPrice: amount, unitMrp: mrp, quantity });
      lines.push({
        variantId,
        productId: product.id,
        productSlug: product.slug,
        title: product.title,
        size: variant.size,
        colour: variant.colour,
        quantity,
        unitPrice: amount,
        unitMrp: mrp,
        lineTotal: lineTotal(amount, quantity),
        image: product.media[0]!,
      });
    }

    const rule = findCoupon(market, body.couponCode);
    const totals = priceBag({
      lines: bagLines,
      market: rules,
      coupon: rule ?? undefined,
    });
    return { market, totals, lines, coupon: couponOutcome(body.couponCode, rule, totals) };
  }
}

function mergeQuantities(items: PriceCartBody['items']): Map<string, number> {
  const map = new Map<string, number>();
  for (const item of items) map.set(item.variantId, (map.get(item.variantId) ?? 0) + item.quantity);
  return map;
}

function findCoupon(market: MarketCode, code: string | undefined): CouponRule | null {
  if (!code) return null;
  const upper = code.toUpperCase();
  return demoCoupons[market].find((c) => c.code === upper) ?? null;
}

function couponOutcome(
  code: string | undefined,
  rule: CouponRule | null,
  totals: BagTotals,
): CouponOutcome | null {
  if (!code) return null;
  if (!rule) return { code, applied: false, reason: 'unknown' };
  if (totals.couponApplied)
    return { code: rule.code, applied: true, discount: totals.couponDiscount };
  return { code: rule.code, applied: false, reason: 'below_min_order', minOrder: rule.minOrder };
}
