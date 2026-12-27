import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type { Currency, PaymentIntentView } from '@kapda/catalog';
import { and, eq, inArray } from 'drizzle-orm';

import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/db.module';
import { payments, refunds, webhookEvents } from '../db/schema';
import type { PaymentRow } from '../db/schema';
import { InventoryService } from '../inventory/inventory.service';
import { InvoicesService } from '../invoices/invoices.service';
import type { MarketRecord } from '../market/market.types';
import { OrdersService } from '../orders/orders.service';
import { MetricsService } from '../telemetry/metrics.service';
import { settleReturnAfterRefund } from '../refunds/settle-return';
import { PAYMENT_PROVIDERS, WebhookSignatureError } from './payment.provider';
import type { PaymentEvent, PaymentProviders, WebhookRequest } from './payment.provider';

export interface WebhookOutcome {
  received: true;
  /** The same event had been stored before; nothing was done this time. */
  duplicate: boolean;
  /** Whether the event changed a payment or an order. */
  applied: boolean;
}

/**
 * Online payments (CHK-2). `start` opens a gateway order for an order awaiting payment; the
 * order moves to `placed` only when a signed webhook reports a capture that matches it.
 */
@Injectable()
export class PaymentsService {
  private readonly log = new Logger(PaymentsService.name);

  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    @Inject(PAYMENT_PROVIDERS) private readonly providers: PaymentProviders,
    private readonly orders: OrdersService,
    private readonly inventory: InventoryService,
    private readonly invoices: InvoicesService,
    private readonly metrics: MetricsService,
  ) {}

  /** Creates the gateway order once per order; a second call returns the same intent. */
  async start(userId: string, market: MarketRecord, orderId: string): Promise<PaymentIntentView> {
    if (!/^[0-9a-f-]{36}$/.test(orderId)) throw new NotFoundException('Order not found');
    const order = await this.orders.findForUser(orderId, userId);
    if (!order) throw new NotFoundException('Order not found');
    // The order's own market prices it; a request from the other market must not re-denominate it.
    if (order.market !== market.code) throw new NotFoundException('Order not found');
    if (order.status !== 'pending_payment') {
      throw new ConflictException('This order is not awaiting payment');
    }
    const currency = order.currency.trim() as Currency;
    const provider = this.providers.for(order.market);
    const [open] = await this.db
      .select()
      .from(payments)
      .where(
        and(
          eq(payments.orderId, order.id),
          eq(payments.provider, provider.name),
          inArray(payments.status, ['created', 'authorized']),
        ),
      )
      .limit(1);
    if (open?.providerOrderId) {
      return this.intent(open, open.providerOrderId, (open.raw as IntentRaw | null)?.client ?? {});
    }
    const created = await provider.createPayment({
      orderId: order.id,
      orderNumber: order.number,
      amount: order.total,
      currency,
    });
    const [row] = await this.db
      .insert(payments)
      .values({
        orderId: order.id,
        provider: provider.name,
        providerOrderId: created.providerOrderId,
        amount: order.total,
        currency,
        status: 'created',
        raw: { client: created.client } satisfies IntentRaw,
      })
      .returning();
    return this.intent(row!, created.providerOrderId, created.client);
  }

  /** Verifies, stores and applies one webhook. Replays and unknown references are ignored. */
  async handleWebhook(providerName: string, request: WebhookRequest): Promise<WebhookOutcome> {
    const provider = this.providers.byName(providerName);
    if (!provider) throw new NotFoundException('Unknown payment provider');
    let event: PaymentEvent;
    try {
      event = provider.parseWebhook(request);
    } catch (err) {
      if (err instanceof WebhookSignatureError) throw new UnauthorizedException(err.message);
      throw err;
    }

    const stored = await this.db
      .insert(webhookEvents)
      .values({ provider: provider.name, eventId: event.eventId, payload: event.raw ?? {} })
      .onConflictDoNothing()
      .returning({ id: webhookEvents.id });
    if (stored.length === 0) return { received: true, duplicate: true, applied: false };
    const webhookId = stored[0]!.id;

    let applied = false;
    if (event.kind === 'refunded' || event.kind === 'refund_failed') {
      applied = await this.applyRefund(provider.name, event);
    } else if (event.kind === 'captured' || event.kind === 'failed') {
      applied = await this.apply(provider.name, event);
    }
    if (applied && (event.kind === 'captured' || event.kind === 'failed')) {
      this.metrics.count(event.kind === 'captured' ? 'payment_captured' : 'payment_failed', {
        provider: provider.name,
      });
    }
    if (applied && event.kind === 'captured') {
      const payment = await this.findByProviderOrder(provider.name, event.providerOrderId);
      if (payment) this.invoices.issueLater(payment.orderId);
    }
    await this.db
      .update(webhookEvents)
      .set({ processedAt: new Date() })
      .where(eq(webhookEvents.id, webhookId));
    return { received: true, duplicate: false, applied };
  }

  async findByProviderOrder(
    providerName: PaymentRow['provider'],
    providerOrderId: string,
  ): Promise<PaymentRow | null> {
    const [row] = await this.db
      .select()
      .from(payments)
      .where(
        and(eq(payments.provider, providerName), eq(payments.providerOrderId, providerOrderId)),
      )
      .limit(1);
    return row ?? null;
  }

  /** The gateway settled or refused a refund we sent (T4.4). */
  private async applyRefund(
    providerName: PaymentRow['provider'],
    event: Extract<PaymentEvent, { kind: 'refunded' | 'refund_failed' }>,
  ): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .select({ refund: refunds })
        .from(refunds)
        .innerJoin(payments, eq(payments.id, refunds.paymentId))
        .where(
          and(
            eq(refunds.providerRefundId, event.providerRefundId),
            eq(payments.provider, providerName),
          ),
        )
        .for('update', { of: refunds });
      if (!row) return false;
      const refund = row.refund;
      if (refund.status === 'refunded' || refund.status === 'failed') return false;
      if (refund.amount !== event.amount || refund.currency.trim() !== event.currency.trim()) {
        this.log.warn({ refundId: refund.id }, 'refund webhook amount does not match');
        return false;
      }
      const now = new Date();
      const status = event.kind === 'refunded' ? 'refunded' : 'failed';
      const [updated] = await tx
        .update(refunds)
        .set({ status, ...(status === 'refunded' ? { completedAt: now } : {}), updatedAt: now })
        .where(eq(refunds.id, refund.id))
        .returning();
      if (status === 'refunded') await settleReturnAfterRefund(tx, this.orders, updated!, null);
      return true;
    });
  }

  private async apply(
    providerName: PaymentRow['provider'],
    event: Extract<PaymentEvent, { kind: 'captured' | 'failed' }>,
  ): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const [payment] = await tx
        .select()
        .from(payments)
        .where(
          and(
            eq(payments.provider, providerName),
            eq(payments.providerOrderId, event.providerOrderId),
          ),
        )
        .for('update');
      if (!payment) return false;
      if (payment.status === 'captured') return false;

      if (event.kind === 'failed') {
        await tx
          .update(payments)
          .set({
            status: 'failed',
            providerPaymentId: event.providerPaymentId,
            method: event.method,
            raw: event.raw,
            updatedAt: new Date(),
          })
          .where(eq(payments.id, payment.id));
        return true;
      }

      const order = await this.orders.findById(payment.orderId, tx);
      if (
        !order ||
        event.amount !== payment.amount ||
        event.currency !== payment.currency.trim() ||
        event.amount !== order.total ||
        event.currency !== order.currency.trim()
      ) {
        // Never place an order for money we did not receive; support sees it in the stored event.
        this.log.error({ paymentId: payment.id, event: event.eventId }, 'Capture does not match');
        return false;
      }
      await tx
        .update(payments)
        .set({
          status: 'captured',
          providerPaymentId: event.providerPaymentId,
          method: event.method,
          raw: event.raw,
          updatedAt: new Date(),
        })
        .where(eq(payments.id, payment.id));
      if (order.status === 'pending_payment') {
        await this.orders.transition(
          order.id,
          { to: 'placed', actorId: null, reason: 'payment verified' },
          tx,
        );
        await this.inventory.confirmHold(tx, order.id);
      }
      return true;
    });
  }

  private intent(
    row: PaymentRow,
    providerOrderId: string,
    client: Record<string, string>,
  ): PaymentIntentView {
    return {
      paymentId: row.id,
      provider: row.provider as PaymentIntentView['provider'],
      providerOrderId,
      amount: row.amount,
      currency: row.currency.trim() as PaymentIntentView['currency'],
      client,
    };
  }
}

interface IntentRaw {
  client: Record<string, string>;
}
