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
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { MarketCode } from '@kapda/catalog';
import type { Request, Response } from 'express';

import { AuthGuard, CurrentUser } from '../auth/auth.guard';
import type { AuthenticatedUser } from '../auth/auth.guard';
import { Roles } from '../auth/roles';
import { RolesGuard } from '../auth/roles.guard';
import { readRawBody } from '../common/read-body';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { Market } from '../market/market.decorator';
import type { MarketRecord } from '../market/market.types';
import { AdminProductsService } from './admin-products.service';
import { ProductSheetService, SHEET_MAX_BYTES } from './product-sheet.service';
import {
  AdminListProductsQuerySchema,
  CreateProductBodySchema,
  CreateVariantBodySchema,
  MarketParamSchema,
  MarketSettingsBodySchema,
  MediaOrderBodySchema,
  PatchProductBodySchema,
  PatchVariantBodySchema,
  PriceBodySchema,
} from './dto/admin-products.body';
import type {
  AdminListProductsQuery,
  CreateProductBody,
  CreateVariantBody,
  MarketSettingsBody,
  MediaOrderBody,
  PatchProductBody,
  PatchVariantBody,
  PriceBody,
} from './dto/admin-products.body';

/** Product management for the console (ADM-1). Catalogue staff and admins. */
@Controller('admin/products')
@UseGuards(AuthGuard, RolesGuard)
@Roles('catalogue', 'admin')
export class AdminProductsController {
  constructor(
    private readonly products: AdminProductsService,
    private readonly sheet: ProductSheetService,
  ) {}

  @Get()
  list(@Query(new ZodValidationPipe(AdminListProductsQuerySchema)) query: AdminListProductsQuery) {
    return this.products.list(query);
  }

  /** Every variant as a spreadsheet, with stock on hand in this market's warehouse (STK-13). */
  @Get('export.csv')
  async exportCsv(@Market() market: MarketRecord, @Res() res: Response) {
    const csv = await this.sheet.exportCsv(market.code);
    const day = new Date().toISOString().slice(0, 10);
    res
      .setHeader('Content-Type', 'text/csv; charset=utf-8')
      .setHeader('Content-Disposition', `attachment; filename="products-${market.code}-${day}.csv"`)
      .setHeader('Cache-Control', 'private, no-store')
      .send(csv);
  }

  /** The same columns back, as `text/csv`. Validates every row before writing anything. */
  @Post('import')
  @HttpCode(200)
  async importCsv(
    @CurrentUser() user: AuthenticatedUser,
    @Ip() ip: string,
    @Market() market: MarketRecord,
    @Query('dryRun') dryRun: string | undefined,
    @Req() req: Request,
  ) {
    const body = await readRawBody(req, SHEET_MAX_BYTES);
    return this.sheet.importCsv(
      market.code,
      body.toString('utf8'),
      { id: user.id, ip },
      dryRun === 'true',
    );
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return this.products.get(id);
  }

  @Post()
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Ip() ip: string,
    @Body(new ZodValidationPipe(CreateProductBodySchema)) body: CreateProductBody,
  ) {
    return this.products.create(body, { id: user.id, ip });
  }

  @Patch(':id')
  patch(
    @CurrentUser() user: AuthenticatedUser,
    @Ip() ip: string,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(PatchProductBodySchema)) body: PatchProductBody,
  ) {
    return this.products.patch(id, body, { id: user.id, ip });
  }

  @Put(':id/markets/:market')
  setMarket(
    @CurrentUser() user: AuthenticatedUser,
    @Ip() ip: string,
    @Param('id') id: string,
    @Param('market', new ZodValidationPipe(MarketParamSchema)) market: MarketCode,
    @Body(new ZodValidationPipe(MarketSettingsBodySchema)) body: MarketSettingsBody,
  ) {
    return this.products.setMarket(id, market, body, { id: user.id, ip });
  }

  @Put(':id/media/order')
  reorderMedia(
    @CurrentUser() user: AuthenticatedUser,
    @Ip() ip: string,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(MediaOrderBodySchema)) body: MediaOrderBody,
  ) {
    return this.products.reorderMedia(id, body, { id: user.id, ip });
  }

  @Post(':id/variants')
  createVariant(
    @CurrentUser() user: AuthenticatedUser,
    @Ip() ip: string,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(CreateVariantBodySchema)) body: CreateVariantBody,
  ) {
    return this.products.createVariant(id, body, { id: user.id, ip });
  }

  @Patch(':id/variants/:variantId')
  patchVariant(
    @CurrentUser() user: AuthenticatedUser,
    @Ip() ip: string,
    @Param('id') id: string,
    @Param('variantId') variantId: string,
    @Body(new ZodValidationPipe(PatchVariantBodySchema)) body: PatchVariantBody,
  ) {
    return this.products.patchVariant(id, variantId, body, { id: user.id, ip });
  }

  @Delete(':id/variants/:variantId')
  @HttpCode(204)
  deleteVariant(
    @CurrentUser() user: AuthenticatedUser,
    @Ip() ip: string,
    @Param('id') id: string,
    @Param('variantId') variantId: string,
  ) {
    return this.products.deleteVariant(id, variantId, { id: user.id, ip });
  }

  @Put(':id/variants/:variantId/prices/:market')
  setPrice(
    @CurrentUser() user: AuthenticatedUser,
    @Ip() ip: string,
    @Param('id') id: string,
    @Param('variantId') variantId: string,
    @Param('market', new ZodValidationPipe(MarketParamSchema)) market: MarketCode,
    @Body(new ZodValidationPipe(PriceBodySchema)) body: PriceBody,
  ) {
    return this.products.setPrice(id, variantId, market, body, { id: user.id, ip });
  }
}
