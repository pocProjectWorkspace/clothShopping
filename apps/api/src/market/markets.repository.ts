import { Inject, Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';

import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/db.module';
import { markets } from '../db/schema';
import { toMarketRecord } from './market.types';
import type { MarketRecord } from './market.types';

@Injectable()
export class MarketsRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Db) {}

  async findAll(): Promise<MarketRecord[]> {
    const rows = await this.db.select().from(markets).orderBy(markets.code);
    return rows.map(toMarketRecord);
  }

  async findByCode(code: string): Promise<MarketRecord | null> {
    const rows = await this.db.select().from(markets).where(eq(markets.code, code)).limit(1);
    return rows[0] ? toMarketRecord(rows[0]) : null;
  }
}
