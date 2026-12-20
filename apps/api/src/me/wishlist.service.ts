import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, inArray } from 'drizzle-orm';

import { CatalogueService } from '../catalogue/catalogue.service';
import type { ProductSummaryView } from '../catalogue/catalogue.service';
import { PostgresCatalogueRepository } from '../catalogue/postgres-catalogue.repository';
import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/db.module';
import { products, wishlistItems } from '../db/schema';
import type { MarketRecord } from '../market/market.types';

@Injectable()
export class WishlistService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    private readonly catalogue: CatalogueService,
    private readonly repo: PostgresCatalogueRepository,
  ) {}

  /** Saved products that are sold in the request market, in the order they were saved. */
  async list(userId: string, market: MarketRecord): Promise<ProductSummaryView[]> {
    const rows = await this.db
      .select({ productId: wishlistItems.productId })
      .from(wishlistItems)
      .where(eq(wishlistItems.userId, userId))
      .orderBy(asc(wishlistItems.createdAt));
    const full = await this.repo.hydrate(rows.map((r) => r.productId));
    const order = new Map(rows.map((r, i) => [r.productId, i]));
    return full
      .filter((p) => p.markets[market.code].active)
      .sort((a, b) => order.get(a.id)! - order.get(b.id)!)
      .map((p) => this.catalogue.summary(p, market.code));
  }

  /** Replaces the whole set. Every id must be a live product. */
  async replace(
    userId: string,
    market: MarketRecord,
    productIds: string[],
  ): Promise<ProductSummaryView[]> {
    const unique = [...new Set(productIds)];
    const live = unique.length
      ? await this.db
          .select({ id: products.id })
          .from(products)
          .where(and(inArray(products.id, unique), eq(products.status, 'live')))
      : [];
    const known = new Set(live.map((r) => r.id));
    const issues = unique.flatMap((id, i) =>
      known.has(id) ? [] : [{ path: ['productIds', i], message: 'Unknown product' }],
    );
    if (issues.length > 0) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'Bad Request',
        message: 'Validation failed',
        issues,
      });
    }
    await this.db.transaction(async (tx) => {
      await tx.delete(wishlistItems).where(eq(wishlistItems.userId, userId));
      if (unique.length > 0) {
        await tx.insert(wishlistItems).values(unique.map((productId) => ({ userId, productId })));
      }
    });
    return this.list(userId, market);
  }
}
