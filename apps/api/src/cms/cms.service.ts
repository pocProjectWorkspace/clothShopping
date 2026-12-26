import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type {
  CmsBlockView,
  CmsPayload,
  CollectionPayload,
  HeroPayload,
  HomeView,
} from '@kapda/catalog';
import { and, asc, eq, inArray } from 'drizzle-orm';

import { AuditService } from '../audit/audit.service';
import { CatalogueService } from '../catalogue/catalogue.service';
import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/db.module';
import { cmsBlocks } from '../db/schema';
import type { CmsBlockRow, CmsPlacementValue } from '../db/schema';
import type { MarketRecord } from '../market/market.types';
import { payloadSchemaFor } from './dto/cms-block.body';
import type { CreateCmsBlockBody, PatchCmsBlockBody } from './dto/cms-block.body';

export interface StaffActor {
  id: string;
  ip?: string | undefined;
}

/**
 * Home page content (ADM-1, T5.9a). Blocks belong to a market and carry a schedule; shoppers
 * get the live ones in position order, with collections hydrated to the same product cards as
 * the rest of the catalogue. Every staff write is audited.
 */
@Injectable()
export class CmsService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    private readonly catalogue: CatalogueService,
    private readonly audit: AuditService,
  ) {}

  async home(market: MarketRecord, now = new Date()): Promise<HomeView> {
    const rows = (await this.rows(market)).filter((r) => isLive(r, now));
    const banners = rows
      .filter((r) => r.placement === 'hero')
      .map((r) => ({ id: r.id, ...(r.payload as HeroPayload) }));
    const collections = [];
    for (const r of rows.filter((r) => r.placement === 'collection')) {
      const payload = r.payload as CollectionPayload;
      const page = await this.catalogue.listByIds(market, payload.productIds);
      if (page.items.length === 0) continue;
      collections.push({
        id: r.id,
        title: payload.title,
        href: payload.href,
        products: page.items,
      });
    }
    return { banners, collections };
  }

  async list(market: MarketRecord): Promise<CmsBlockView[]> {
    const now = new Date();
    return (await this.rows(market)).map((r) => toView(r, now));
  }

  async create(
    market: MarketRecord,
    body: CreateCmsBlockBody,
    actor: StaffActor,
  ): Promise<CmsBlockView> {
    const payload = this.checkPayload(body.placement, body.payload);
    const [row] = await this.db.transaction(async (tx) => {
      const inserted = await tx
        .insert(cmsBlocks)
        .values({
          market: market.code,
          placement: body.placement,
          payload,
          startsAt: body.startsAt ? new Date(body.startsAt) : null,
          endsAt: body.endsAt ? new Date(body.endsAt) : null,
          position: body.position ?? (await this.nextPosition(tx, market, body.placement)),
        })
        .returning();
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'cms.create',
          entity: 'cms_block',
          entityId: inserted[0]!.id,
          after: {
            placement: body.placement,
            payload,
            startsAt: body.startsAt,
            endsAt: body.endsAt,
          },
          ip: actor.ip,
        },
        tx,
      );
      return inserted;
    });
    return toView(row!, new Date());
  }

  async update(
    market: MarketRecord,
    id: string,
    body: PatchCmsBlockBody,
    actor: StaffActor,
  ): Promise<CmsBlockView> {
    const before = await this.one(market, id);
    const payload = body.payload ? this.checkPayload(before.placement, body.payload) : undefined;
    const [row] = await this.db.transaction(async (tx) => {
      const updated = await tx
        .update(cmsBlocks)
        .set({
          ...(payload ? { payload } : {}),
          ...(body.startsAt !== undefined
            ? { startsAt: body.startsAt ? new Date(body.startsAt) : null }
            : {}),
          ...(body.endsAt !== undefined
            ? { endsAt: body.endsAt ? new Date(body.endsAt) : null }
            : {}),
          ...(body.position !== undefined ? { position: body.position } : {}),
          updatedAt: new Date(),
        })
        .where(eq(cmsBlocks.id, before.id))
        .returning();
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'cms.update',
          entity: 'cms_block',
          entityId: before.id,
          before: {
            payload: before.payload,
            startsAt: before.startsAt,
            endsAt: before.endsAt,
            position: before.position,
          },
          after: body,
          ip: actor.ip,
        },
        tx,
      );
      return updated;
    });
    return toView(row!, new Date());
  }

  async remove(market: MarketRecord, id: string, actor: StaffActor): Promise<void> {
    const before = await this.one(market, id);
    await this.db.transaction(async (tx) => {
      await tx.delete(cmsBlocks).where(eq(cmsBlocks.id, before.id));
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'cms.delete',
          entity: 'cms_block',
          entityId: before.id,
          before: { placement: before.placement, payload: before.payload },
          ip: actor.ip,
        },
        tx,
      );
    });
  }

  /** Sets positions 0..n for the given ids of one placement; ids from elsewhere are refused. */
  async reorder(
    market: MarketRecord,
    placement: CmsPlacementValue,
    ids: string[],
    actor: StaffActor,
  ): Promise<CmsBlockView[]> {
    const rows = await this.db
      .select({ id: cmsBlocks.id })
      .from(cmsBlocks)
      .where(
        and(
          eq(cmsBlocks.market, market.code),
          eq(cmsBlocks.placement, placement),
          inArray(cmsBlocks.id, ids),
        ),
      );
    if (rows.length !== new Set(ids).size) {
      throw new BadRequestException('Every id must be a block of this placement in this market');
    }
    await this.db.transaction(async (tx) => {
      for (const [position, id] of ids.entries()) {
        await tx
          .update(cmsBlocks)
          .set({ position, updatedAt: new Date() })
          .where(eq(cmsBlocks.id, id));
      }
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'cms.reorder',
          entity: 'cms_placement',
          entityId: `${market.code}:${placement}`,
          after: { ids },
          ip: actor.ip,
        },
        tx,
      );
    });
    return this.list(market);
  }

  private checkPayload(placement: CmsPlacementValue, raw: unknown): CmsPayload {
    const parsed = payloadSchemaFor(placement).safeParse(raw);
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'Validation failed',
        issues: parsed.error.issues.map((i) => ({ ...i, path: ['payload', ...i.path] })),
      });
    }
    return parsed.data;
  }

  private async nextPosition(
    tx: Pick<Db, 'select'>,
    market: MarketRecord,
    placement: CmsPlacementValue,
  ): Promise<number> {
    const rows = await tx
      .select({ position: cmsBlocks.position })
      .from(cmsBlocks)
      .where(and(eq(cmsBlocks.market, market.code), eq(cmsBlocks.placement, placement)));
    return rows.reduce((max, r) => Math.max(max, r.position + 1), 0);
  }

  private rows(market: MarketRecord): Promise<CmsBlockRow[]> {
    return this.db
      .select()
      .from(cmsBlocks)
      .where(eq(cmsBlocks.market, market.code))
      .orderBy(asc(cmsBlocks.placement), asc(cmsBlocks.position), asc(cmsBlocks.createdAt));
  }

  private async one(market: MarketRecord, id: string): Promise<CmsBlockRow> {
    if (!/^[0-9a-f-]{36}$/.test(id)) throw new NotFoundException('Block not found');
    const [row] = await this.db
      .select()
      .from(cmsBlocks)
      .where(and(eq(cmsBlocks.id, id), eq(cmsBlocks.market, market.code)))
      .limit(1);
    if (!row) throw new NotFoundException('Block not found');
    return row;
  }
}

function isLive(row: CmsBlockRow, now: Date): boolean {
  return (
    (row.startsAt === null || row.startsAt <= now) && (row.endsAt === null || row.endsAt > now)
  );
}

function toView(row: CmsBlockRow, now: Date): CmsBlockView {
  return {
    id: row.id,
    market: row.market.trim() as CmsBlockView['market'],
    placement: row.placement,
    payload: row.payload,
    startsAt: row.startsAt?.toISOString() ?? null,
    endsAt: row.endsAt?.toISOString() ?? null,
    position: row.position,
    live: isLive(row, now),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
