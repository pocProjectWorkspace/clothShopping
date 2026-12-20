import { Controller, Get, UseGuards } from '@nestjs/common';

import { publicUser } from '../auth/auth.controller';
import { AuthGuard, CurrentUser } from '../auth/auth.guard';
import type { AuthenticatedUser } from '../auth/auth.guard';
import { Roles } from '../auth/roles';
import { RolesGuard } from '../auth/roles.guard';
import { UsersRepository } from '../users/users.repository';

/** Every /admin route sits behind AuthGuard and RolesGuard (staff role plus 2-step verification). */
@Controller('admin')
@UseGuards(AuthGuard, RolesGuard)
export class AdminController {
  constructor(private readonly users: UsersRepository) {}

  /** The signed-in staff member: any staff role. */
  @Get('me')
  @Roles()
  me(@CurrentUser() current: AuthenticatedUser) {
    return { id: current.id, roles: current.roles, amr: current.claims.amr };
  }

  /** Staff accounts and their roles. Admins only. */
  @Get('staff')
  @Roles('admin')
  async staff() {
    const items = await this.users.listStaff();
    return { items: items.map(publicUser) };
  }
}
