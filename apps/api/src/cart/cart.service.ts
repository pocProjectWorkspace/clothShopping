import {
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { lineTotal, priceBag } from '@kapda/catalog';
import type {
  BagLine,
  BagTotals,
  CartView,
  CouponOutcome,
  MarketCode,
  PricedCart,
  PricedLine,
} from '@kapda/catalog';

import { CATALOGUE_REPOSITORY } from '../catalogue/catalogue.repository';
import type { CatalogueRepository, VariantHit } from '../catalogue/catalogue.repository';
import { CouponsService } from '../coupons/coupons.service';
import type { CouponEvaluation } from '../coupons/coupon-rules';
import type { MarketRecord } from '../market/market.types';
import { mergeItems } from './cart-merge';
import type { CartLineInput } from './cart-merge';
import { CartStore } from './cart-store';
import type { StoredCart } from './cart-store';
import type { MergeCartBody, SetCartCouponBody } from './dto/cart.bodies';
import type { PriceCartBody } from './dto/price-cart.body';

export type { CouponOutcome, PricedCart, PricedLine } from '@kapda/catalog';

interface Priced {
  cart: PricedCart;
  /** Variant ids that are unknown, inactive or not sold in the market. */
  unavailable: string[];
}

@Injectable()
export class CartService {
  constructor(
    @Inject(CATALOGUE_REPOSITORY) private readonly repo: CatalogueRepository,
    private readonly store: CartStore,
    private readonly coupons: CouponsService,
  ) {}

  /** Prices a device bag. Anything unavailable is a client error, since the device holds the bag. */
  async price(rules: MarketRecord, body: PriceCartBody): Promise<PricedCart> {
    const { cart, unavailable } = await this.priceLines(rules, body.items, body.couponCode);
    if (unavailable.length > 0) {
      throw new UnprocessableEntityException({
        statusCode: 422,
        error: 'Unprocessable Entity',
        message: 'Some items are not available in this market',
        unavailable,
      });
    }
    return cart;
  }

  /** The account cart, priced; lines no longer sold here are dropped and reported. */
  async get(userId: string, rules: MarketRecord): Promise<CartView> {
    return this.view(userId, rules, await this.store.get(userId));
  }

  /** Empties the account cart, for instance once its lines became an order. */
  async clear(userId: string): Promise<void> {
    await this.store.save(userId, { items: [], couponCode: null });
  }

  /** Sets one line's quantity (0 removes it). The variant must be sold in the market. */
  async setItem(
    userId: string,
    rules: MarketRecord,
    variantId: string,
    quantity: number,
  ): Promise<CartView> {
    if (quantity > 0) {
      const hit = (await this.repo.findVariants([variantId])).get(variantId);
      if (!hit) throw new NotFoundException('Unknown variant');
      if (!soldIn(hit, rules.code)) {
        throw new UnprocessableEntityException('This item is not available in this market');
      }
    }
    const current = await this.store.get(userId);
    const others = current.items.filter((i) => i.variantId !== variantId);
    const items = quantity > 0 ? [...others, { variantId, quantity }] : others;
    const saved = await this.store.save(userId, {
      ...current,
      items: keepOrder(current.items, items),
    });
    return this.view(userId, rules, saved);
  }

  async setCoupon(userId: string, rules: MarketRecord, body: SetCartCouponBody): Promise<CartView> {
    const current = await this.store.get(userId);
    const couponCode = body.code ? body.code.toUpperCase() : null;
    return this.view(userId, rules, await this.store.save(userId, { ...current, couponCode }));
  }

  /**
   * Folds the device bag into the account cart at sign-in (CART-2). With a bag id the merge is
   * idempotent: the same device bag counts once however often the request arrives.
   */
  async merge(userId: string, rules: MarketRecord, body: MergeCartBody): Promise<CartView> {
    if (body.bagId && !(await this.store.claimMerge(userId, body.bagId))) {
      return { ...(await this.get(userId, rules)), skipped: [] };
    }
    try {
      return await this.mergeInto(userId, rules, body);
    } catch (err) {
      if (body.bagId) await this.store.releaseMerge(userId, body.bagId);
      throw err;
    }
  }

  private async mergeInto(
    userId: string,
    rules: MarketRecord,
    body: MergeCartBody,
  ): Promise<CartView> {
    const current = await this.store.get(userId);
    const hits = await this.repo.findVariants(body.items.map((i) => i.variantId));
    const skipped: string[] = [];
    const takeable: CartLineInput[] = [];
    for (const line of body.items) {
      const hit = hits.get(line.variantId);
      if (hit && soldIn(hit, rules.code)) takeable.push(line);
      else if (line.quantity > 0) skipped.push(line.variantId);
    }
    const next: StoredCart = {
      items: mergeItems(current.items, takeable),
      couponCode: body.couponCode ? body.couponCode.toUpperCase() : current.couponCode,
    };
    const saved = await this.store.save(userId, next);
    const view = await this.view(userId, rules, saved);
    return { ...view, skipped: [...new Set(skipped)] };
  }

  private async view(userId: string, rules: MarketRecord, stored: StoredCart): Promise<CartView> {
    const { cart, unavailable } = await this.priceLines(
      rules,
      stored.items,
      stored.couponCode ?? undefined,
      userId,
    );
    if (unavailable.length > 0) {
      const gone = new Set(unavailable);
      await this.store.save(userId, {
        ...stored,
        items: stored.items.filter((i) => !gone.has(i.variantId)),
      });
    }
    return { ...cart, removed: unavailable };
  }

  private async priceLines(
    rules: MarketRecord,
    items: readonly CartLineInput[],
    couponCode: string | undefined,
    userId?: string,
  ): Promise<Priced> {
    const market = rules.code;
    const quantities = mergeQuantities(items);
    const hits = await this.repo.findVariants([...quantities.keys()]);

    const unavailable: string[] = [];
    const lines: PricedLine[] = [];
    const bagLines: BagLine[] = [];
    for (const [variantId, quantity] of quantities) {
      const hit = hits.get(variantId);
      if (!hit || !soldIn(hit, market)) {
        unavailable.push(variantId);
        continue;
      }
      const { product, variant } = hit;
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

    const evaluation = couponCode ? await this.coupons.resolve(market, couponCode, userId) : null;
    const rule = evaluation?.ok ? evaluation.rule : undefined;
    const totals = priceBag({ lines: bagLines, market: rules, coupon: rule });
    return {
      cart: { market, totals, lines, coupon: couponOutcome(couponCode, evaluation, totals) },
      unavailable,
    };
  }
}

function soldIn(hit: VariantHit, market: MarketCode): boolean {
  return hit.product.markets[market].active;
}

/** Keeps existing lines in their order and appends new ones, so the bag does not jump about. */
function keepOrder(previous: readonly CartLineInput[], next: readonly CartLineInput[]) {
  const rank = new Map(previous.map((l, i) => [l.variantId, i]));
  return [...next].sort(
    (a, b) => (rank.get(a.variantId) ?? Infinity) - (rank.get(b.variantId) ?? Infinity),
  );
}

function mergeQuantities(items: readonly CartLineInput[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const item of items) {
    if (item.quantity <= 0) continue;
    map.set(item.variantId, (map.get(item.variantId) ?? 0) + item.quantity);
  }
  return map;
}

function couponOutcome(
  code: string | undefined,
  evaluation: CouponEvaluation | null,
  totals: BagTotals,
): CouponOutcome | null {
  if (!code || !evaluation) return null;
  const shown = code.trim().toUpperCase();
  if (!evaluation.ok) return { code: shown, applied: false, reason: evaluation.reason };
  const { rule } = evaluation;
  if (totals.couponApplied)
    return { code: rule.code, applied: true, discount: totals.couponDiscount };
  return { code: rule.code, applied: false, reason: 'below_min_order', minOrder: rule.minOrder };
}
