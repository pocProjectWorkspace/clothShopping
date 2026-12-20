import { demoCategories, demoProducts, marketCodes } from '@kapda/catalog';
import { eq, sql } from 'drizzle-orm';

import type { Db } from './db.module';
import { demoUuid } from './demo-uuid';
import {
  categories,
  productMarkets,
  productMedia,
  products,
  variantPrices,
  variants,
} from './schema';

/** Upserts the demo catalogue (8 categories, 24 products) with stable ids. Safe to run repeatedly. */
export async function seedCatalogue(db: Db): Promise<void> {
  await db.transaction(async (tx) => {
    for (const c of demoCategories) {
      const row = {
        id: demoUuid(c.id),
        slug: c.slug,
        name: c.name,
        attributeSet: c.attributeSet,
        sizes: c.sizes,
        sizeChart: c.sizeChart ?? null,
        image: c.image,
        position: c.position,
      };
      await tx
        .insert(categories)
        .values(row)
        .onConflictDoUpdate({ target: categories.id, set: { ...row, updatedAt: sql`now()` } });
    }
    for (const p of demoProducts) {
      const id = demoUuid(p.id);
      const row = {
        id,
        categoryId: demoUuid(p.categoryId),
        slug: p.slug,
        title: p.title,
        description: p.description,
        attributes: p.attributes,
        status: 'live' as const,
        ratingAvg: p.rating.toFixed(1),
        ratingCount: p.ratingCount,
        trueToSize: (p.trueToSizePct / 100).toFixed(2),
        createdAt: new Date(p.createdAt),
      };
      await tx
        .insert(products)
        .values(row)
        .onConflictDoUpdate({ target: products.id, set: { ...row, updatedAt: sql`now()` } });
      for (const market of marketCodes) {
        const flags = p.markets[market];
        const pm = {
          productId: id,
          market,
          active: flags.active,
          freeDelivery: flags.freeDelivery,
          codAvailable: flags.codAvailable,
        };
        await tx
          .insert(productMarkets)
          .values(pm)
          .onConflictDoUpdate({
            target: [productMarkets.productId, productMarkets.market],
            set: pm,
          });
      }
      await tx.delete(productMedia).where(eq(productMedia.productId, id));
      await tx.insert(productMedia).values(
        p.media.map((m, i) => ({
          id: demoUuid(`${p.id}-media-${i}`),
          productId: id,
          s3Key: m.src,
          position: i,
          alt: m.alt,
        })),
      );
      for (const [i, v] of p.variants.entries()) {
        const vid = demoUuid(v.id);
        const vrow = {
          id: vid,
          productId: id,
          sku: v.sku,
          size: v.size,
          colour: v.colour,
          weightG: v.weightG,
          active: true,
          position: i,
        };
        await tx
          .insert(variants)
          .values(vrow)
          .onConflictDoUpdate({ target: variants.id, set: { ...vrow, updatedAt: sql`now()` } });
        for (const market of marketCodes) {
          const price = {
            variantId: vid,
            market,
            price: v.prices[market].amount,
            mrp: v.prices[market].mrp,
          };
          await tx
            .insert(variantPrices)
            .values(price)
            .onConflictDoUpdate({
              target: [variantPrices.variantId, variantPrices.market],
              set: price,
            });
        }
      }
    }
  });
}
