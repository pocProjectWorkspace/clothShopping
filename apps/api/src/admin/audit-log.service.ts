import { Inject, Injectable } from '@nestjs/common';
import type { AuditEntryView, AuditPageView } from '@kapda/catalog';
import { and, count, desc, eq, gte, lte } from 'drizzle-orm';

import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/db.module';
import { auditLog, users } from '../db/schema';

export interface AuditQuery {
  entity?: string | undefined;
  entityId?: string | undefined;
  action?: string | undefined;
  actorId?: string | undefined;
  from?: Date | undefined;
  to?: Date | undefined;
  page: number;
  pageSize: number;
}

/** Reads the audit trail for the console (ADM-2, T5.10). Rows are never changed here. */
@Injectable()
export class AuditLogService {
  constructor(@Inject(DRIZZLE) private readonly db: Db) {}

  async list(q: AuditQuery): Promise<AuditPageView> {
    const where = and(
      q.entity ? eq(auditLog.entity, q.entity) : undefined,
      q.entityId ? eq(auditLog.entityId, q.entityId) : undefined,
      q.action ? eq(auditLog.action, q.action) : undefined,
      q.actorId ? eq(auditLog.actorId, q.actorId) : undefined,
      q.from ? gte(auditLog.at, q.from) : undefined,
      q.to ? lte(auditLog.at, q.to) : undefined,
    );
    const [rows, totals, entities] = await Promise.all([
      this.db
        .select({ entry: auditLog, actorName: users.name, actorPhone: users.phone })
        .from(auditLog)
        .leftJoin(users, eq(users.id, auditLog.actorId))
        .where(where)
        .orderBy(desc(auditLog.at), desc(auditLog.id))
        .limit(q.pageSize)
        .offset((q.page - 1) * q.pageSize),
      this.db.select({ n: count() }).from(auditLog).where(where),
      this.db.selectDistinct({ entity: auditLog.entity }).from(auditLog).orderBy(auditLog.entity),
    ]);
    return {
      items: rows.map((r): AuditEntryView => ({
        id: r.entry.id,
        actor: { id: r.entry.actorId, name: r.actorName ?? null, phone: maskPhone(r.actorPhone) },
        action: r.entry.action,
        entity: r.entry.entity,
        entityId: r.entry.entityId,
        before: r.entry.before,
        after: r.entry.after,
        ip: r.entry.ip,
        at: r.entry.at.toISOString(),
      })),
      total: totals[0]?.n ?? 0,
      page: q.page,
      pageSize: q.pageSize,
      entities: entities.map((e) => e.entity),
    };
  }
}

/** The audit log names who acted without showing a full phone number: dial code, dots, last four digits. */
export function maskPhone(phone: string | null): string | null {
  if (!phone) return null;
  const head = phone.slice(0, 3);
  const tail = phone.slice(-4);
  return `${head}${'•'.repeat(Math.max(1, phone.length - head.length - tail.length))}${tail}`;
}
