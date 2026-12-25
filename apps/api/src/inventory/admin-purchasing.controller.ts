import {
  Body,
  Controller,
  Get,
  HttpCode,
  Ip,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';

import { AuthGuard, CurrentUser } from '../auth/auth.guard';
import type { AuthenticatedUser } from '../auth/auth.guard';
import { Roles } from '../auth/roles';
import { RolesGuard } from '../auth/roles.guard';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { Market } from '../market/market.decorator';
import type { MarketRecord } from '../market/market.types';
import { GoodsReceiptsService } from './goods-receipts.service';
import { PurchasingService } from './purchasing.service';

const Uuid = z.string().uuid();
const ContactSchema = z
  .object({
    person: z.string().trim().max(120).optional(),
    email: z.string().trim().email().max(254).optional(),
    phone: z.string().trim().max(32).optional(),
    address: z.string().trim().max(500).optional(),
  })
  .strict();
const SupplierCreateSchema = z.object({
  name: z.string().trim().min(1).max(160),
  contact: ContactSchema.optional(),
  taxId: z.string().trim().min(1).max(40).nullable().optional(),
  active: z.boolean().optional(),
});
const SupplierPatchSchema = SupplierCreateSchema.partial().refine(
  (b) => Object.keys(b).length > 0,
  'Nothing to change',
);
const SupplierListQuerySchema = z.object({ all: z.enum(['true', 'false']).optional() });

const LineSchema = z.object({
  variantId: Uuid,
  qtyOrdered: z.number().int().min(1).max(1_000_000),
  unitCost: z.number().int().min(0).max(1_000_000_000),
});
const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
const PurchaseOrderCreateSchema = z.object({
  supplierId: Uuid,
  expectedAt: IsoDate.nullable().optional(),
  note: z.string().trim().max(1000).nullable().optional(),
  lines: z.array(LineSchema).min(1).max(500),
});
const PurchaseOrderPatchSchema = z
  .object({
    supplierId: Uuid.optional(),
    expectedAt: IsoDate.nullable().optional(),
    note: z.string().trim().max(1000).nullable().optional(),
    lines: z.array(LineSchema).min(1).max(500).optional(),
  })
  .refine((b) => Object.keys(b).length > 0, 'Nothing to change');
const ReceiptLineSchema = z
  .object({
    poLineId: Uuid.optional(),
    barcode: z.string().trim().min(1).max(64).optional(),
    sku: z.string().trim().min(1).max(64).optional(),
    qty: z.number().int().min(1).max(100_000),
  })
  .refine((l) => l.poLineId || l.barcode || l.sku, 'Say which line: poLineId, barcode or sku');
const ReceiptBodySchema = z.object({
  lines: z.array(ReceiptLineSchema).min(1).max(500),
  note: z.string().trim().min(1).max(500).optional(),
});
const CloseShortBodySchema = z.object({ note: z.string().trim().min(1).max(500) });
const PurchaseOrderListQuerySchema = z.object({
  status: z.enum(['draft', 'sent', 'partly_received', 'received', 'cancelled']).optional(),
});

/** Suppliers and purchase orders for the market's warehouse (STK-5). */
@Controller('admin/inventory')
@UseGuards(AuthGuard, RolesGuard)
@Roles('warehouse', 'admin')
export class AdminPurchasingController {
  constructor(
    private readonly purchasing: PurchasingService,
    private readonly receipts: GoodsReceiptsService,
  ) {}

  @Get('suppliers')
  listSuppliers(
    @Market() market: MarketRecord,
    @Query(new ZodValidationPipe(SupplierListQuerySchema))
    query: z.infer<typeof SupplierListQuerySchema>,
  ) {
    return this.purchasing.listSuppliers(market, query.all === 'true');
  }

  @Get('suppliers/:id')
  getSupplier(
    @Market() market: MarketRecord,
    @Param('id', new ZodValidationPipe(Uuid)) id: string,
  ) {
    return this.purchasing.getSupplier(market, id);
  }

  @Post('suppliers')
  @HttpCode(201)
  createSupplier(
    @CurrentUser() user: AuthenticatedUser,
    @Ip() ip: string,
    @Market() market: MarketRecord,
    @Body(new ZodValidationPipe(SupplierCreateSchema)) body: z.infer<typeof SupplierCreateSchema>,
  ) {
    return this.purchasing.createSupplier(market, body, { id: user.id, ip });
  }

  @Patch('suppliers/:id')
  updateSupplier(
    @CurrentUser() user: AuthenticatedUser,
    @Ip() ip: string,
    @Market() market: MarketRecord,
    @Param('id', new ZodValidationPipe(Uuid)) id: string,
    @Body(new ZodValidationPipe(SupplierPatchSchema)) body: z.infer<typeof SupplierPatchSchema>,
  ) {
    return this.purchasing.updateSupplier(market, id, body, { id: user.id, ip });
  }

  @Get('purchase-orders')
  list(
    @Market() market: MarketRecord,
    @Query(new ZodValidationPipe(PurchaseOrderListQuerySchema))
    query: z.infer<typeof PurchaseOrderListQuerySchema>,
  ) {
    return this.purchasing.list(market, query.status);
  }

  @Get('purchase-orders/:id')
  get(@Market() market: MarketRecord, @Param('id', new ZodValidationPipe(Uuid)) id: string) {
    return this.purchasing.get(market, id);
  }

  @Post('purchase-orders')
  @HttpCode(201)
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Ip() ip: string,
    @Market() market: MarketRecord,
    @Body(new ZodValidationPipe(PurchaseOrderCreateSchema))
    body: z.infer<typeof PurchaseOrderCreateSchema>,
  ) {
    return this.purchasing.create(market, body, { id: user.id, ip });
  }

  @Patch('purchase-orders/:id')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Ip() ip: string,
    @Market() market: MarketRecord,
    @Param('id', new ZodValidationPipe(Uuid)) id: string,
    @Body(new ZodValidationPipe(PurchaseOrderPatchSchema))
    body: z.infer<typeof PurchaseOrderPatchSchema>,
  ) {
    return this.purchasing.update(market, id, body, { id: user.id, ip });
  }

  @Post('purchase-orders/:id/send')
  @HttpCode(200)
  send(
    @CurrentUser() user: AuthenticatedUser,
    @Ip() ip: string,
    @Market() market: MarketRecord,
    @Param('id', new ZodValidationPipe(Uuid)) id: string,
  ) {
    return this.purchasing.send(market, id, { id: user.id, ip });
  }

  @Post('purchase-orders/:id/cancel')
  @HttpCode(200)
  cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Ip() ip: string,
    @Market() market: MarketRecord,
    @Param('id', new ZodValidationPipe(Uuid)) id: string,
  ) {
    return this.purchasing.cancel(market, id, { id: user.id, ip });
  }

  /** A delivery against the order: lines by PO line, barcode or SKU (STK-6). */
  @Post('purchase-orders/:id/receipts')
  @HttpCode(201)
  receive(
    @CurrentUser() user: AuthenticatedUser,
    @Ip() ip: string,
    @Market() market: MarketRecord,
    @Param('id', new ZodValidationPipe(Uuid)) id: string,
    @Body(new ZodValidationPipe(ReceiptBodySchema)) body: z.infer<typeof ReceiptBodySchema>,
  ) {
    return this.receipts.receive(market, id, body, { id: user.id, ip });
  }

  @Get('purchase-orders/:id/receipts')
  listReceipts(
    @Market() market: MarketRecord,
    @Param('id', new ZodValidationPipe(Uuid)) id: string,
  ) {
    return this.receipts.list(market, id);
  }

  /** Closes a partly received order as complete; the shortfall stays on record. */
  @Post('purchase-orders/:id/close')
  @HttpCode(200)
  closeShort(
    @CurrentUser() user: AuthenticatedUser,
    @Ip() ip: string,
    @Market() market: MarketRecord,
    @Param('id', new ZodValidationPipe(Uuid)) id: string,
    @Body(new ZodValidationPipe(CloseShortBodySchema)) body: z.infer<typeof CloseShortBodySchema>,
  ) {
    return this.purchasing.closeShort(market, id, body.note, { id: user.id, ip });
  }
}
