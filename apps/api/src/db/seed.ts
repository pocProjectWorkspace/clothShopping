import { markets as marketRules } from '@kapda/catalog';
import { sql } from 'drizzle-orm';

import { createDb } from './db.module';
import type { Db } from './db.module';
import { markets } from './schema';
import type { NewMarketRow } from './schema';
import { seedCatalogue } from './seed-catalogue';
import { seedCmsBlocks } from './seed-cms';
import { seedCoupons } from './seed-coupons';
import { seedInventory } from './seed-inventory';

/** Upserts the IN and AE market rows from the shared market rules. Safe to run repeatedly. */
export async function seedMarkets(db: Db): Promise<void> {
  const rows: NewMarketRow[] = Object.values(marketRules).map((m) => ({
    code: m.code,
    name: m.name,
    currency: m.currency,
    locale: m.locale,
    dialCode: m.dialCode,
    addressRules: m.address,
    taxKind: m.taxKind,
    taxSlabs: m.taxSlabs,
    freeDeliveryThreshold: m.freeDeliveryThreshold,
    deliveryFee: m.deliveryFee,
    returnWindowDays: m.returnWindowDays,
    codAvailable: m.codAvailable,
    codMaxOrderValue: m.codMaxOrderValue,
    codExcludedLocations: m.codExcludedLocations,
    stockApprovalValue: m.stockApprovalValue,
    stockApprovalUnits: m.stockApprovalUnits,
    fyStartMonth: m.financialYearStartMonth,
    deliveryDaysMin: m.deliveryDays.min,
    deliveryDaysMax: m.deliveryDays.max,
    defaultLocation: m.defaultLocation,
    active: true,
  }));
  await db
    .insert(markets)
    .values(rows)
    .onConflictDoUpdate({
      target: markets.code,
      set: {
        name: sql`excluded.name`,
        currency: sql`excluded.currency`,
        locale: sql`excluded.locale`,
        dialCode: sql`excluded.dial_code`,
        addressRules: sql`excluded.address_rules`,
        taxKind: sql`excluded.tax_kind`,
        taxSlabs: sql`excluded.tax_slabs`,
        freeDeliveryThreshold: sql`excluded.free_delivery_threshold`,
        deliveryFee: sql`excluded.delivery_fee`,
        returnWindowDays: sql`excluded.return_window_days`,
        codAvailable: sql`excluded.cod_available`,
        codMaxOrderValue: sql`excluded.cod_max_order_value`,
        codExcludedLocations: sql`excluded.cod_excluded_locations`,
        stockApprovalValue: sql`excluded.stock_approval_value`,
        stockApprovalUnits: sql`excluded.stock_approval_units`,
        fyStartMonth: sql`excluded.fy_start_month`,
        deliveryDaysMin: sql`excluded.delivery_days_min`,
        deliveryDaysMax: sql`excluded.delivery_days_max`,
        defaultLocation: sql`excluded.default_location`,
        updatedAt: sql`now()`,
      },
    });
}

/** Everything a fresh database needs: markets, the demo catalogue, coupons, stock and home banners. */
export async function seedAll(db: Db): Promise<void> {
  await seedMarkets(db);
  await seedCatalogue(db);
  await seedCoupons(db);
  await seedInventory(db);
  await seedCmsBlocks(db);
}

if (require.main === module) {
  const url = process.env['DATABASE_URL'];
  if (!url) {
    console.error('DATABASE_URL is required');
    process.exit(1);
  }
  const { pool, db } = createDb(url);
  seedAll(db)
    .then(() => console.log('Seeded markets, demo catalogue, coupons and demo stock'))
    .catch((err: unknown) => {
      console.error(err);
      process.exit(1);
    })
    .finally(() => pool.end());
}
