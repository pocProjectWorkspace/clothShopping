import { Inject, Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';

import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/db.module';
import { markets } from '../db/schema';
import { toMarketRecord } from './market.types';
import type { MarketRecord } from './market.types';

const CACHE_TTL_MS = 60_000;

@Injectable()
export class MarketsRepository {
  private cache: { at: number; byCode: Map<string, MarketRecord> } | null = null;

  constructor(@Inject(DRIZZLE) private readonly db: Db) {}

  async findAll(): Promise<MarketRecord[]> {
    const rows = await this.db.select().from(markets).orderBy(markets.code);
    return rows.map(toMarketRecord);
  }

  async findByCode(code: string): Promise<MarketRecord | null> {
    const rows = await this.db.select().from(markets).where(eq(markets.code, code)).limit(1);
    return rows[0] ? toMarketRecord(rows[0]) : null;
  }

  /** Every market, re-read at most once a minute per process; `invalidate()` after a settings change. */
  async findAllCached(): Promise<Map<string, MarketRecord>> {
    if (this.cache && Date.now() - this.cache.at < CACHE_TTL_MS) return this.cache.byCode;
    const rows = await this.findAll();
    const byCode = new Map(rows.map((m) => [m.code, m] as const));
    this.cache = { at: Date.now(), byCode };
    return byCode;
  }

  invalidate(): void {
    this.cache = null;
  }
}
