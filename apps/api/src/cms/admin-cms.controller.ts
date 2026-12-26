import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Ip,
  Param,
  Patch,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';

import { AuthGuard, CurrentUser } from '../auth/auth.guard';
import type { AuthenticatedUser } from '../auth/auth.guard';
import { Roles } from '../auth/roles';
import { RolesGuard } from '../auth/roles.guard';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { Market } from '../market/market.decorator';
import type { MarketRecord } from '../market/market.types';
import { CmsService } from './cms.service';
import {
  CreateCmsBlockBodySchema,
  PatchCmsBlockBodySchema,
  ReorderCmsBodySchema,
} from './dto/cms-block.body';
import type { CreateCmsBlockBody, PatchCmsBlockBody, ReorderCmsBody } from './dto/cms-block.body';

/** Catalogue staff and admins edit the market's home page content (ADM-1). */
@Controller('admin/cms')
@UseGuards(AuthGuard, RolesGuard)
@Roles('catalogue', 'admin')
export class AdminCmsController {
  constructor(private readonly cms: CmsService) {}

  @Get()
  async list(@Market() market: MarketRecord) {
    return { items: await this.cms.list(market) };
  }

  @Post()
  create(
    @Market() market: MarketRecord,
    @CurrentUser() user: AuthenticatedUser,
    @Ip() ip: string,
    @Body(new ZodValidationPipe(CreateCmsBlockBodySchema)) body: CreateCmsBlockBody,
  ) {
    return this.cms.create(market, body, { id: user.id, ip });
  }

  @Put('order')
  reorder(
    @Market() market: MarketRecord,
    @CurrentUser() user: AuthenticatedUser,
    @Ip() ip: string,
    @Body(new ZodValidationPipe(ReorderCmsBodySchema)) body: ReorderCmsBody,
  ) {
    return this.cms.reorder(market, body.placement, body.ids, { id: user.id, ip });
  }

  @Patch(':id')
  update(
    @Market() market: MarketRecord,
    @CurrentUser() user: AuthenticatedUser,
    @Ip() ip: string,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(PatchCmsBlockBodySchema)) body: PatchCmsBlockBody,
  ) {
    return this.cms.update(market, id, body, { id: user.id, ip });
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(
    @Market() market: MarketRecord,
    @CurrentUser() user: AuthenticatedUser,
    @Ip() ip: string,
    @Param('id') id: string,
  ) {
    await this.cms.remove(market, id, { id: user.id, ip });
  }
}
