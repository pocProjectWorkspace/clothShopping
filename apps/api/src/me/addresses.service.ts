import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';

import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/db.module';
import { addresses } from '../db/schema';
import type { AddressRow } from '../db/schema';
import { uuidv7 } from '../db/uuid';
import type { MarketRecord } from '../market/market.types';
import { addressSchemaFor } from './address.schema';
import type { AddressInput } from './address.schema';

export interface AddressView {
  id: string;
  name: string;
  phone: string;
  line1: string;
  line2: string | null;
  landmark: string | null;
  area: string | null;
  city: string;
  region: string;
  postalCode: string | null;
  isDefault: boolean;
}

@Injectable()
export class AddressesService {
  constructor(@Inject(DRIZZLE) private readonly db: Db) {}

  /** One of the shopper's addresses, or 404. */
  async get(userId: string, id: string): Promise<AddressView> {
    return toView(await this.find(userId, id));
  }

  async list(userId: string): Promise<AddressView[]> {
    const rows = await this.db
      .select()
      .from(addresses)
      .where(eq(addresses.userId, userId))
      .orderBy(desc(addresses.isDefault), desc(addresses.createdAt));
    return rows.map(toView);
  }

  /** Validates against the market's rules. The first address, or one flagged, becomes the default. */
  async create(userId: string, market: MarketRecord, body: unknown): Promise<AddressView> {
    const input = this.validate(market, body);
    return this.db.transaction(async (tx) => {
      const existing = await tx
        .select({ id: addresses.id })
        .from(addresses)
        .where(eq(addresses.userId, userId));
      const isDefault = existing.length === 0 || input.isDefault === true;
      if (isDefault)
        await tx.update(addresses).set({ isDefault: false }).where(eq(addresses.userId, userId));
      const [row] = await tx
        .insert(addresses)
        .values({ id: uuidv7(), userId, ...toColumns(input), isDefault })
        .returning();
      return toView(row!);
    });
  }

  async update(
    userId: string,
    market: MarketRecord,
    id: string,
    body: unknown,
  ): Promise<AddressView> {
    const current = await this.find(userId, id);
    // Partial update: merge over the stored row (nulls become absent), then validate the whole address again.
    const { id: _id, ...stored } = toView(current);
    const base = Object.fromEntries(Object.entries(stored).filter(([, v]) => v !== null));
    const patch = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
    const merged = { ...base, ...patch };
    const input = this.validate(market, merged);
    return this.db.transaction(async (tx) => {
      if (input.isDefault)
        await tx.update(addresses).set({ isDefault: false }).where(eq(addresses.userId, userId));
      const [row] = await tx
        .update(addresses)
        .set({
          ...toColumns(input),
          isDefault: input.isDefault ?? current.isDefault,
          updatedAt: new Date(),
        })
        .where(and(eq(addresses.id, id), eq(addresses.userId, userId)))
        .returning();
      return toView(row!);
    });
  }

  /** Deleting the default promotes the most recent remaining address. */
  async remove(userId: string, id: string): Promise<void> {
    const current = await this.find(userId, id);
    await this.db.transaction(async (tx) => {
      await tx.delete(addresses).where(eq(addresses.id, current.id));
      if (current.isDefault) {
        const [next] = await tx
          .select({ id: addresses.id })
          .from(addresses)
          .where(eq(addresses.userId, userId))
          .orderBy(desc(addresses.createdAt))
          .limit(1);
        if (next)
          await tx.update(addresses).set({ isDefault: true }).where(eq(addresses.id, next.id));
      }
    });
  }

  private validate(market: MarketRecord, body: unknown): AddressInput {
    return new ZodValidationPipe(addressSchemaFor(market.addressRules)).transform(body);
  }

  private async find(userId: string, id: string): Promise<AddressRow> {
    if (!/^[0-9a-f-]{36}$/.test(id)) throw new BadRequestException('Invalid address id');
    const rows = await this.db
      .select()
      .from(addresses)
      .where(and(eq(addresses.id, id), eq(addresses.userId, userId)))
      .limit(1);
    if (!rows[0]) throw new NotFoundException('Address not found');
    return rows[0];
  }
}

function toColumns(input: AddressInput) {
  return {
    name: input.name,
    phone: input.phone,
    line1: input.line1,
    line2: input.line2 ?? null,
    landmark: input.landmark ?? null,
    area: input.area ?? null,
    city: input.city,
    region: input.region,
    postalCode: input.postalCode ?? null,
  };
}

function toView(row: AddressRow): AddressView {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    line1: row.line1,
    line2: row.line2,
    landmark: row.landmark,
    area: row.area,
    city: row.city,
    region: row.region,
    postalCode: row.postalCode,
    isDefault: row.isDefault,
  };
}
