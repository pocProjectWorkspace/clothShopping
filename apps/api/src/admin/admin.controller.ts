import { Body, Controller, Get, Ip, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { z } from 'zod';

import { publicUser } from '../auth/auth.controller';
import { AuthGuard, CurrentUser } from '../auth/auth.guard';
import type { AuthenticatedUser } from '../auth/auth.guard';
import { Roles, STAFF_ROLES } from '../auth/roles';
import { RolesGuard } from '../auth/roles.guard';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { Market } from '../market/market.decorator';
import type { MarketRecord } from '../market/market.types';
import { UsersRepository } from '../users/users.repository';
import { StaffService } from './staff.service';

const StaffRoles = z.array(z.enum(STAFF_ROLES)).max(STAFF_ROLES.length);
const InviteSchema = z.object({
  phone: z.string().trim().min(5).max(20),
  name: z.string().trim().min(1).max(80).optional(),
  roles: StaffRoles.min(1),
});
const RolesSchema = z.object({ roles: StaffRoles });

/** Every /admin route sits behind AuthGuard and RolesGuard (staff role plus 2-step verification). */
@Controller('admin')
@UseGuards(AuthGuard, RolesGuard)
export class AdminController {
  constructor(
    private readonly users: UsersRepository,
    private readonly staff: StaffService,
  ) {}

  /** The signed-in staff member: any staff role. */
  @Get('me')
  @Roles()
  me(@CurrentUser() current: AuthenticatedUser) {
    return { id: current.id, roles: current.roles, amr: current.claims.amr };
  }

  /** Staff accounts and their roles. Admins only. */
  @Get('staff')
  @Roles('admin')
  async staff_() {
    const items = await this.users.listStaff();
    return { items: items.map(publicUser) };
  }

  /** Invite a colleague by phone with one or more roles (T5.10). */
  @Post('staff/invites')
  @Roles('admin')
  invite(
    @Market() market: MarketRecord,
    @CurrentUser() current: AuthenticatedUser,
    @Ip() ip: string,
    @Body(new ZodValidationPipe(InviteSchema)) body: z.infer<typeof InviteSchema>,
  ) {
    return this.staff.invite(market, body, { id: current.id, ip });
  }

  /** Replace a person's staff roles; an empty list removes console access (T5.10). */
  @Patch('staff/:id/roles')
  @Roles('admin')
  setRoles(
    @CurrentUser() current: AuthenticatedUser,
    @Ip() ip: string,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(RolesSchema)) body: z.infer<typeof RolesSchema>,
  ) {
    return this.staff.setRoles(id, body.roles, { id: current.id, ip });
  }
}
