import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { z } from 'zod';

import { AuthGuard } from '../auth/auth.guard';
import { Roles } from '../auth/roles';
import { RolesGuard } from '../auth/roles.guard';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { AuditLogService } from './audit-log.service';

const Instant = z
  .string()
  .datetime({ offset: true })
  .transform((s) => new Date(s));
const QuerySchema = z.object({
  entity: z.string().trim().min(1).max(60).optional(),
  entityId: z.string().trim().min(1).max(120).optional(),
  action: z.string().trim().min(1).max(80).optional(),
  actorId: z.string().uuid().optional(),
  from: Instant.optional(),
  to: Instant.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});

/** Admins read the audit log (ADM-2). */
@Controller('admin/audit')
@UseGuards(AuthGuard, RolesGuard)
@Roles('admin')
export class AuditController {
  constructor(private readonly audit: AuditLogService) {}

  @Get()
  list(@Query(new ZodValidationPipe(QuerySchema)) query: z.infer<typeof QuerySchema>) {
    return this.audit.list(query);
  }
}
