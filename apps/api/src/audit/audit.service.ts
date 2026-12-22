import { Inject, Injectable } from '@nestjs/common';

import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/db.module';
import { auditLog } from '../db/schema';
import type { Tx } from '../orders/orders.service';

export interface AuditEntry {
  actorId: string;
  action: string;
  entity: string;
  entityId: string;
  before?: unknown;
  after?: unknown;
  ip?: string | undefined;
}

/** Writes the audit trail of staff actions. Pass the transaction so the entry lands with the change. */
@Injectable()
export class AuditService {
  constructor(@Inject(DRIZZLE) private readonly db: Db) {}

  async record(entry: AuditEntry, tx?: Tx): Promise<void> {
    await (tx ?? this.db).insert(auditLog).values({
      actorId: entry.actorId,
      action: entry.action,
      entity: entry.entity,
      entityId: entry.entityId,
      before: entry.before ?? null,
      after: entry.after ?? null,
      ip: entry.ip ?? null,
    });
  }
}
