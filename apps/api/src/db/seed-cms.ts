import { demoBanners, marketCodes } from '@kapda/catalog';
import { and, count, eq } from 'drizzle-orm';

import type { Db } from './db.module';
import { cmsBlocks } from './schema';

/** Gives each market its demo hero banner once; later edits in the console are left alone. */
export async function seedCmsBlocks(db: Db): Promise<void> {
  for (const market of marketCodes) {
    const [row] = await db
      .select({ n: count() })
      .from(cmsBlocks)
      .where(and(eq(cmsBlocks.market, market), eq(cmsBlocks.placement, 'hero')));
    if ((row?.n ?? 0) > 0) continue;
    await db.insert(cmsBlocks).values(
      demoBanners[market].map((b, position) => ({
        market,
        placement: 'hero' as const,
        payload: { eyebrow: b.eyebrow, title: b.title, cta: b.cta, href: b.href },
        position,
      })),
    );
  }
}
