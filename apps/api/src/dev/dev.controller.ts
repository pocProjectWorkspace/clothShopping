import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';

import { normalisePhone } from '../auth/phone';
import { APP_CONFIG } from '../config/config';
import type { AppConfig } from '../config/config';
import { Market } from '../market/market.decorator';
import type { MarketRecord } from '../market/market.types';
import { signFakeWebhook } from '../payments/fake-payment.provider';
import { PaymentsService } from '../payments/payments.service';
import { signFakeCourierWebhook } from '../courier/fake-courier.provider';
import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/db.module';
import { stockLevels, variants } from '../db/schema';
import { FulfilmentService } from '../fulfilment/fulfilment.service';
import { InventoryService } from '../inventory/inventory.service';
import { OrdersService } from '../orders/orders.service';
import { STAFF_ROLES } from '../auth/roles';
import { FakeSmsProvider } from '../sms/fake-sms.provider';
import { UsersRepository } from '../users/users.repository';
import { ZodValidationPipe } from '../common/zod-validation.pipe';

const QuerySchema = z.object({ phone: z.string().trim().min(5).max(20) });
const StockBodySchema = z.object({
  sku: z.string().trim().min(1).max(40),
  minAvailable: z.number().int().min(1).max(1000),
});
const StaffBodySchema = z.object({
  phone: z.string().trim().min(5).max(20),
  role: z.enum(STAFF_ROLES),
});

/**
 * Development helpers. With SMS_MODE=fake no text message leaves the machine, so the code a
 * shopper would have received is read back here (Playwright signs in this way). The route
 * answers 404 whenever a real SMS provider is configured, and production refuses fake mode.
 */
@Controller('dev')
export class DevController {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly fake: FakeSmsProvider,
    private readonly payments: PaymentsService,
    private readonly fulfilment: FulfilmentService,
    private readonly orders: OrdersService,
    private readonly users: UsersRepository,
    private readonly inventory: InventoryService,
    @Inject(DRIZZLE) private readonly db: Db,
  ) {}

  /**
   * Tops a variant up so at least `minAvailable` units can be sold in the market's warehouse.
   * Browser suites order the same demo kurta on every local run and would otherwise sell it out;
   * the top-up is a normal receipt through the inventory service. Only with SMS_MODE=fake.
   */
  @Post('stock')
  @HttpCode(200)
  async stock(
    @Market() market: MarketRecord,
    @Body(new ZodValidationPipe(StockBodySchema)) body: z.infer<typeof StockBodySchema>,
  ) {
    if (this.config.sms.mode !== 'fake') throw new NotFoundException();
    const [variant] = await this.db
      .select({ id: variants.id })
      .from(variants)
      .where(eq(variants.sku, body.sku))
      .limit(1);
    if (!variant) throw new NotFoundException('No variant with that SKU');
    const warehouse = await this.inventory.warehouseFor(market.code);
    const [level] = await this.db
      .select({ onHand: stockLevels.onHand, reserved: stockLevels.reserved })
      .from(stockLevels)
      .where(and(eq(stockLevels.variantId, variant.id), eq(stockLevels.warehouseId, warehouse.id)))
      .limit(1);
    const available = (level?.onHand ?? 0) - (level?.reserved ?? 0);
    const received = Math.max(0, body.minAvailable - available);
    if (received > 0) {
      await this.db.transaction((tx) =>
        this.inventory.receive(tx, {
          warehouseId: warehouse.id,
          variantId: variant.id,
          qty: received,
          unitCost: null,
          actorId: null,
          refType: 'dev_top_up',
        }),
      );
    }
    return { sku: body.sku, received, available: available + received };
  }

  /**
   * Gives a phone number a staff role so a browser test can sign in to the console. Only with
   * SMS_MODE=fake (404 otherwise), which production refuses; the account is created if needed.
   */
  @Post('staff')
  @HttpCode(200)
  async staff(
    @Market() market: MarketRecord,
    @Body(new ZodValidationPipe(StaffBodySchema)) body: z.infer<typeof StaffBodySchema>,
  ) {
    if (this.config.sms.mode !== 'fake') throw new NotFoundException();
    const phone = normalisePhone(body.phone, market.dialCode);
    if (!phone) throw new BadRequestException('Not a phone number');
    // Two browser tests may grant the same number at once; whoever loses the insert re-reads.
    const user =
      (await this.users.findByPhone(phone)) ??
      (await this.users.create({ phone }).catch(() => this.users.findByPhone(phone)));
    if (!user) throw new BadRequestException('Could not create the account');
    await this.users.grantRole(user.id, body.role);
    const fresh = await this.users.findById(user.id);
    return { id: user.id, roles: fresh?.roles ?? [] };
  }

  /**
   * Walks a placed order through pack, pickup and delivery with the fake courier, so a browser
   * test can reach the return flow. Only with COURIER_MODE=fake (404 otherwise). The audit row
   * names the shopper as the actor, since there is no staff member in the loop.
   */
  @Post('orders/:id/deliver')
  @HttpCode(200)
  async deliver(@Market() market: MarketRecord, @Param('id') id: string) {
    if (this.config.courier.mode !== 'fake') throw new NotFoundException();
    const order = await this.orders.findById(id);
    if (!order) throw new NotFoundException('No such order');
    const parcel =
      order.status === 'placed'
        ? await this.fulfilment.pack(market, order.id, { id: order.userId })
        : await this.fulfilment.forwardShipment(order.id);
    if (!parcel) throw new BadRequestException('The order has no parcel to deliver');
    for (const status of ['picked_up', 'delivered']) {
      const raw = JSON.stringify({ id: `scan_${randomUUID()}`, awb: parcel.awb, status });
      await this.fulfilment.track('fake', {
        rawBody: Buffer.from(raw),
        headers: { 'x-fake-signature': signFakeCourierWebhook(raw) },
      });
    }
    return { awb: parcel.awb };
  }

  @Get('otp')
  lastOtp(@Market() market: MarketRecord, @Query() raw: unknown) {
    if (this.config.sms.mode !== 'fake') throw new NotFoundException();
    const parsed = QuerySchema.safeParse(raw);
    if (!parsed.success) throw new BadRequestException('phone is required');
    const phone = normalisePhone(parsed.data.phone, market.dialCode);
    if (!phone) throw new BadRequestException('Not a phone number');
    const message = [...this.fake.sent].reverse().find((m) => m.to === phone);
    const code = message?.body.match(/\b(\d{6})\b/)?.[1];
    if (!code) throw new NotFoundException('No code has been sent to that phone');
    return { phone, code };
  }

  /**
   * Stands in for the fake gateway's hosted page: "pays" the intent by sending the same signed
   * capture webhook a real gateway would. Only with PAYMENT_MODE=fake (404 otherwise).
   */
  @Post('payments/:providerOrderId/capture')
  @HttpCode(200)
  async capture(@Param('providerOrderId') providerOrderId: string) {
    if (this.config.payments.mode !== 'fake') throw new NotFoundException();
    const payment = await this.payments.findByProviderOrder('fake', providerOrderId);
    if (!payment) throw new NotFoundException('No such payment');
    const raw = JSON.stringify({
      id: `evt_${randomUUID()}`,
      type: 'payment.captured',
      payment: {
        id: `pay_${randomUUID()}`,
        orderId: providerOrderId,
        amount: payment.amount,
        currency: payment.currency.trim(),
        method: 'fake',
      },
    });
    return this.payments.handleWebhook('fake', {
      rawBody: Buffer.from(raw),
      headers: { 'x-fake-signature': signFakeWebhook(raw) },
    });
  }
}
