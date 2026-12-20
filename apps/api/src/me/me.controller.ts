import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Patch,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';

import { publicUser } from '../auth/auth.controller';
import { AuthGuard, CurrentUser } from '../auth/auth.guard';
import type { AuthenticatedUser } from '../auth/auth.guard';
import { Market } from '../market/market.decorator';
import type { MarketRecord } from '../market/market.types';
import { UsersRepository } from '../users/users.repository';
import type { User } from '../users/users.repository';
import { AccountService } from './account.service';
import { AddressesService } from './addresses.service';

/** The signed-in shopper's account: profile, addresses, data export and deletion. */
@Controller('me')
@UseGuards(AuthGuard)
export class MeController {
  constructor(
    private readonly users: UsersRepository,
    private readonly addresses: AddressesService,
    private readonly account: AccountService,
  ) {}

  @Get()
  async me(@CurrentUser() current: AuthenticatedUser) {
    return publicUser(await this.activeUser(current));
  }

  @Get('addresses')
  async listAddresses(@CurrentUser() current: AuthenticatedUser) {
    const user = await this.activeUser(current);
    return { items: await this.addresses.list(user.id) };
  }

  /** Validation follows the market's address rules, so the body schema is built per request. */
  @Post('addresses')
  async createAddress(
    @CurrentUser() current: AuthenticatedUser,
    @Market() market: MarketRecord,
    @Body() body: unknown,
  ) {
    const user = await this.activeUser(current);
    return this.addresses.create(user.id, market, body);
  }

  @Patch('addresses/:id')
  async updateAddress(
    @CurrentUser() current: AuthenticatedUser,
    @Market() market: MarketRecord,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const user = await this.activeUser(current);
    return this.addresses.update(user.id, market, id, body);
  }

  @Delete('addresses/:id')
  @HttpCode(204)
  async deleteAddress(
    @CurrentUser() current: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<void> {
    const user = await this.activeUser(current);
    await this.addresses.remove(user.id, id);
  }

  @Post('data-export')
  @HttpCode(200)
  async dataExport(
    @CurrentUser() current: AuthenticatedUser,
    @Res({ passthrough: true }) res: Response,
  ) {
    const user = await this.activeUser(current);
    res.setHeader('Content-Disposition', `attachment; filename="kapda-data-${user.id}.json"`);
    return this.account.exportData(user);
  }

  @Delete()
  @HttpCode(204)
  async deleteAccount(@CurrentUser() current: AuthenticatedUser): Promise<void> {
    const user = await this.activeUser(current);
    await this.account.deleteAccount(user.id);
  }

  private async activeUser(current: AuthenticatedUser): Promise<User> {
    const user = await this.users.findById(current.id);
    if (!user || user.status !== 'active') throw new NotFoundException('Account not found');
    return user;
  }
}
