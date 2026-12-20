import { Controller, Get, NotFoundException, UseGuards } from '@nestjs/common';

import { publicUser } from '../auth/auth.controller';
import { AuthGuard, CurrentUser } from '../auth/auth.guard';
import type { AuthenticatedUser } from '../auth/auth.guard';
import { UsersRepository } from '../users/users.repository';

/** The signed-in shopper's account. T2.5 adds addresses, wishlist, export and deletion. */
@Controller('me')
@UseGuards(AuthGuard)
export class MeController {
  constructor(private readonly users: UsersRepository) {}

  @Get()
  async me(@CurrentUser() current: AuthenticatedUser) {
    const user = await this.users.findById(current.id);
    if (!user || user.status !== 'active') throw new NotFoundException('Account not found');
    return publicUser(user);
  }
}
