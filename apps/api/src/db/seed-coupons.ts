import { demoCoupons, marketCodes } from '@kapda/catalog';
import { sql } from 'drizzle-orm';

import type { Db } from './db.module';
import { coupons } from './schema';
import type { NewCouponRow } from './schema';

/** Upserts the demo coupons per market. Safe to run repeatedly. */
export async function seedCoupons(db: Db): Promise<void> {
  const rows: NewCouponRow[] = marketCodes.flatMap((market) =>
    demoCoupons[market].map((c) => ({
      market,
      code: c.code,
      kind: c.kind,
      value: c.value,
      maxDiscount: c.maxDiscount ?? null,
      minOrder: c.minOrder,
    })),
  );
  if (rows.length === 0) return;
  await db
    .insert(coupons)
    .values(rows)
    .onConflictDoUpdate({
      target: [coupons.market, coupons.code],
      set: {
        kind: sql`excluded.kind`,
        value: sql`excluded.value`,
        maxDiscount: sql`excluded.max_discount`,
        minOrder: sql`excluded.min_order`,
        updatedAt: sql`now()`,
      },
    });
}
