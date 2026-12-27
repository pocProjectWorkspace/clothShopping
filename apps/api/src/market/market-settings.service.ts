import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { MarketSettingsView } from '@kapda/catalog';
import { eq } from 'drizzle-orm';

import { AuditService } from '../audit/audit.service';
import { APP_CONFIG } from '../config/config';
import type { AppConfig } from '../config/config';
import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/db.module';
import { markets } from '../db/schema';
import type { MarketRow } from '../db/schema';
import type { MarketRecord } from './market.types';
import { MarketsRepository } from './markets.repository';

export interface MarketSettingsPatch {
  deliveryFee?: number;
  freeDeliveryThreshold?: number;
  returnWindowDays?: number;
  codAvailable?: boolean;
  codMaxOrderValue?: number | null;
  codExcludedLocations?: string[];
  deliveryDaysMin?: number;
  deliveryDaysMax?: number;
}

/**
 * The fees and switches an admin changes per market (ADM-1, T5.9b). Pricing, COD checks and
 * return windows all read the markets row, so a change applies to the next request once the
 * per-process cache is dropped (here, at once; elsewhere within a minute).
 */
@Injectable()
export class MarketSettingsService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    private readonly repo: MarketsRepository,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async get(market: MarketRecord): Promise<MarketSettingsView> {
    const row = await this.repo.findByCode(market.code);
    if (!row) throw new NotFoundException('Market not found');
    return toView(row, this.config.catalogueSync.role);
  }

  async update(
    market: MarketRecord,
    patch: MarketSettingsPatch,
    actor: { id: string; ip?: string | undefined },
  ): Promise<MarketSettingsView> {
    const before = await this.get(market);
    const [row] = await this.db.transaction(async (tx) => {
      const updated = await tx
        .update(markets)
        .set({ ...patch, updatedAt: new Date() })
        .where(eq(markets.code, market.code))
        .returning();
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'market.update',
          entity: 'market',
          entityId: market.code,
          before: pick(before, patch),
          after: patch,
          ip: actor.ip,
        },
        tx,
      );
      return updated;
    });
    this.repo.invalidate();
    return toView(row!, this.config.catalogueSync.role);
  }
}

function pick(view: MarketSettingsView, patch: MarketSettingsPatch): Partial<MarketSettingsView> {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(patch)) out[key] = view[key as keyof MarketSettingsView];
  return out as Partial<MarketSettingsView>;
}

function toView(
  row: MarketRow | MarketRecord,
  catalogueSync: MarketSettingsView['catalogueSync'],
): MarketSettingsView {
  return {
    code: row.code.trim() as MarketSettingsView['code'],
    currency: row.currency.trim() as MarketSettingsView['currency'],
    deliveryFee: row.deliveryFee,
    freeDeliveryThreshold: row.freeDeliveryThreshold,
    returnWindowDays: row.returnWindowDays,
    codAvailable: row.codAvailable,
    codMaxOrderValue: row.codMaxOrderValue,
    codExcludedLocations: row.codExcludedLocations,
    deliveryDaysMin: row.deliveryDaysMin,
    deliveryDaysMax: row.deliveryDaysMax,
    catalogueSync,
  };
}
