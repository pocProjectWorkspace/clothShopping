import { demoProducts, marketCodes, markets as marketRules } from '@kapda/catalog';

import type { Db } from './db.module';
import { demoUuid } from './demo-uuid';
import { stockLevels, stockMovements, warehouses } from './schema';

const DEMO_UNITS = 25;

/**
 * One warehouse per market and demo stock for every variant sold there. Stock already seeded
 * is left alone, so later movements are never overwritten by a re-run.
 */
export async function seedInventory(db: Db): Promise<void> {
  for (const market of marketCodes) {
    const warehouseId = demoUuid(`warehouse-${market}`);
    await db
      .insert(warehouses)
      .values({
        id: warehouseId,
        market,
        name: `${marketRules[market].defaultLocation} warehouse`,
        address: { city: marketRules[market].defaultLocation },
      })
      .onConflictDoNothing();
    for (const product of demoProducts) {
      if (!product.markets[market].active) continue;
      for (const variant of product.variants) {
        const variantId = demoUuid(variant.id);
        const inserted = await db
          .insert(stockLevels)
          .values({ variantId, warehouseId, onHand: DEMO_UNITS })
          .onConflictDoNothing()
          .returning({ variantId: stockLevels.variantId });
        if (inserted.length === 0) continue;
        await db.insert(stockMovements).values({
          variantId,
          warehouseId,
          type: 'receipt',
          qty: DEMO_UNITS,
          reason: 'demo seed',
        });
      }
    }
  }
}
