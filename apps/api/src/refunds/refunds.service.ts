import { ConflictException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import type { AdminRefundView, RefundReportView } from '@kapda/catalog';
import { Worker } from 'bullmq';
import type { ConnectionOptions, Job } from 'bullmq';
import { and, asc, desc, eq, gte, lt, lte, sql } from 'drizzle-orm';

import { AuditService } from '../audit/audit.service';
import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/db.module';
import { orders, payments, refunds } from '../db/schema';
import type { OrderRow, PayoutDetails, RefundRow, RefundStatus } from '../db/schema';
import {
  QUEUE_CONNECTION,
  QUEUE_PREFIX,
  REFUNDS_QUEUE,
  REFUNDS_QUEUE_NAME,
} from '../jobs/queue.module';
import type { RefundJob, RefundsQueue } from '../jobs/queue.module';
import type { MarketRecord } from '../market/market.types';
import { OrdersService } from '../orders/orders.service';
import type { Tx } from '../orders/orders.service';
import { PAYMENT_PROVIDERS } from '../payments/payment.provider';
import type { PaymentProviders } from '../payments/payment.provider';
import { toAdminRefundView } from './refund-view';
import { settleReturnAfterRefund } from './settle-return';

export interface StaffActor {
  id: string;
  ip?: string | undefined;
}

/** How often the sweep retries refunds the gateway has not taken yet. */
export const REFUND_SWEEP_EVERY_MS = 15 * 60 * 1000;

/**
 * Money back to shoppers (T4.4). Refunds to the original payment go through the market's
 * gateway and complete on its webhook; bank and wallet refunds for cash orders wait for the
 * shopper's details and are paid by finance, who records the reference. Every row is written
 * by `owe` so cancellations, RTO and returns all land here.
 */
@Injectable()
export class RefundsService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger(RefundsService.name);
  private worker: Worker<RefundJob> | undefined;

  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    @Inject(PAYMENT_PROVIDERS) private readonly providers: PaymentProviders,
    @Inject(REFUNDS_QUEUE) private readonly queue: RefundsQueue,
    @Inject(QUEUE_CONNECTION) private readonly connection: ConnectionOptions,
    @Inject(QUEUE_PREFIX) private readonly prefix: string,
    private readonly orders: OrdersService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Records what is owed, inside the caller's transaction. A captured gateway payment is paid
   * back to its source; anything else (cash) is paid by bank transfer once the shopper tells us
   * where. Call `kick` after the transaction commits.
   */
  async owe(
    tx: Tx,
    input: { order: OrderRow; amount: number; reason: string; returnId?: string | null },
  ): Promise<RefundRow> {
    const [captured] = await tx
      .select()
      .from(payments)
      .where(
        and(
          eq(payments.orderId, input.order.id),
          eq(payments.status, 'captured'),
          sql`${payments.provider} <> 'cod'`,
        ),
      )
      .limit(1);
    const [row] = await tx
      .insert(refunds)
      .values({
        orderId: input.order.id,
        returnId: input.returnId ?? null,
        paymentId: captured?.id ?? null,
        amount: input.amount,
        currency: input.order.currency.trim(),
        method: captured ? 'original' : 'bank',
        status: 'pending',
        reason: input.reason,
      })
      .returning();
    return row!;
  }

  /** Queues the gateway call for a refund to the original payment; a no-op for bank refunds. */
  async kick(refund: Pick<RefundRow, 'id' | 'method'>): Promise<void> {
    if (refund.method !== 'original') return;
    try {
      await this.queue.add('refund', { refundId: refund.id }, { jobId: `refund-${refund.id}` });
    } catch (err) {
      // The sweep picks it up; the money is not lost, only later.
      this.log.warn({ refundId: refund.id, err }, 'could not queue refund');
    }
  }

  /**
   * Sends one pending original-method refund to the gateway. The row is claimed first with a
   * conditional update, so the queue job and the sweep can never both ask the gateway.
   */
  async process(refundId: string): Promise<RefundStatus> {
    const [row] = await this.db.select().from(refunds).where(eq(refunds.id, refundId)).limit(1);
    if (!row) throw new NotFoundException('Refund not found');
    if (row.status !== 'pending' || row.method !== 'original') return row.status;
    if (!row.paymentId) return this.mark(row.id, 'failed', { reason: 'no payment to refund to' });
    const [payment] = await this.db
      .select()
      .from(payments)
      .where(eq(payments.id, row.paymentId))
      .limit(1);
    if (!payment?.providerPaymentId || payment.provider === 'cod') {
      return this.mark(row.id, 'failed', { reason: 'payment has no gateway id' });
    }
    const provider = this.providers.byName(payment.provider);
    if (!provider) return this.mark(row.id, 'failed', { reason: 'gateway not configured' });

    const [claimed] = await this.db
      .update(refunds)
      .set({ status: 'processing', updatedAt: new Date() })
      .where(and(eq(refunds.id, row.id), eq(refunds.status, 'pending')))
      .returning({ id: refunds.id });
    if (!claimed) return 'processing';
    try {
      const result = await provider.refund({
        providerPaymentId: payment.providerPaymentId,
        amount: row.amount,
        currency: row.currency.trim() as 'INR' | 'AED',
        reference: row.id,
      });
      return this.mark(row.id, result.status, { providerRefundId: result.providerRefundId });
    } catch (err) {
      this.log.error({ refundId: row.id, err }, 'gateway refused the refund');
      return this.mark(row.id, 'failed', {});
    }
  }

  /** Retries anything still pending at the gateway that has been waiting more than a minute. */
  async sweep(now: Date = new Date()): Promise<number> {
    const stale = await this.db
      .select({ id: refunds.id })
      .from(refunds)
      .where(
        and(
          eq(refunds.status, 'pending'),
          eq(refunds.method, 'original'),
          lt(refunds.createdAt, new Date(now.getTime() - 60_000)),
        ),
      )
      .limit(100);
    for (const row of stale) await this.process(row.id);
    return stale.length;
  }

  /** The shopper tells us where a bank or wallet refund should go. */
  async submitPayout(
    userId: string,
    orderId: string,
    refundId: string,
    details: PayoutDetails,
  ): Promise<RefundRow> {
    if (!/^[0-9a-f-]{36}$/.test(orderId) || !/^[0-9a-f-]{36}$/.test(refundId)) {
      throw new NotFoundException('Refund not found');
    }
    const order = await this.orders.findForUser(orderId, userId);
    if (!order) throw new NotFoundException('Refund not found');
    const [row] = await this.db
      .select()
      .from(refunds)
      .where(and(eq(refunds.id, refundId), eq(refunds.orderId, order.id)))
      .limit(1);
    if (!row) throw new NotFoundException('Refund not found');
    if (row.method === 'original') {
      throw new ConflictException('This refund goes back to the original payment');
    }
    if (row.status !== 'pending') throw new ConflictException('This refund is already on its way');
    const [updated] = await this.db
      .update(refunds)
      .set({ payoutDetails: details, method: details.kind, updatedAt: new Date() })
      .where(eq(refunds.id, row.id))
      .returning();
    return updated!;
  }

  /** `showPayout` is true only for finance and admin; everyone else sees masked account details. */
  async list(
    market: MarketRecord,
    status: RefundStatus | undefined,
    showPayout: boolean,
  ): Promise<AdminRefundView[]> {
    const rows = await this.db
      .select({
        refund: refunds,
        order: { id: orders.id, number: orders.number, market: orders.market },
      })
      .from(refunds)
      .innerJoin(orders, eq(orders.id, refunds.orderId))
      .where(
        status
          ? and(eq(orders.market, market.code), eq(refunds.status, status))
          : eq(orders.market, market.code),
      )
      .orderBy(asc(refunds.createdAt));
    return rows.map((r) => toAdminRefundView(r.refund, r.order, showPayout));
  }

  /** Finance has paid a bank or wallet refund by hand and records the transaction reference. */
  async complete(
    market: MarketRecord,
    refundId: string,
    reference: string,
    actor: StaffActor,
  ): Promise<AdminRefundView> {
    const { refund, order } = await this.load(market, refundId);
    if (refund.method === 'original') {
      throw new ConflictException(
        'Refunds to the original payment complete on the gateway webhook',
      );
    }
    if (refund.status === 'refunded') throw new ConflictException('Already refunded');
    if (!refund.payoutDetails) {
      throw new ConflictException('The shopper has not given account details yet');
    }
    await this.db.transaction(async (tx) => {
      const now = new Date();
      await tx
        .update(refunds)
        .set({ status: 'refunded', payoutReference: reference, completedAt: now, updatedAt: now })
        .where(eq(refunds.id, refund.id));
      await settleReturnAfterRefund(tx, this.orders, refund, actor.id);
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'refund.complete',
          entity: 'refund',
          entityId: refund.id,
          before: { status: refund.status },
          after: { status: 'refunded', reference },
          ip: actor.ip,
        },
        tx,
      );
    });
    const fresh = await this.load(market, refundId);
    return toAdminRefundView(fresh.refund, order);
  }

  /** Reconciliation for a date range (inclusive days, UTC) in the request market. */
  async report(market: MarketRecord, from: Date, to: Date): Promise<RefundReportView> {
    const end = new Date(to);
    end.setUTCHours(23, 59, 59, 999);
    const rows = await this.db
      .select({
        refund: refunds,
        order: { id: orders.id, number: orders.number, market: orders.market },
      })
      .from(refunds)
      .innerJoin(orders, eq(orders.id, refunds.orderId))
      .where(
        and(
          eq(orders.market, market.code),
          gte(refunds.createdAt, from),
          lte(refunds.createdAt, end),
        ),
      )
      .orderBy(desc(refunds.createdAt));
    const zero = () => ({ count: 0, amount: 0 });
    const totals: RefundReportView['totals'] = {
      pending: zero(),
      processing: zero(),
      refunded: zero(),
      failed: zero(),
    };
    const byMethod: RefundReportView['byMethod'] = {
      original: zero(),
      bank: zero(),
      wallet: zero(),
    };
    for (const { refund } of rows) {
      totals[refund.status].count += 1;
      totals[refund.status].amount += refund.amount;
      byMethod[refund.method].count += 1;
      byMethod[refund.method].amount += refund.amount;
    }
    return {
      market: market.code,
      currency: market.currency,
      from: from.toISOString().slice(0, 10),
      to: to.toISOString().slice(0, 10),
      totals,
      byMethod,
      items: rows.map((r) => toAdminRefundView(r.refund, r.order)),
    };
  }

  private async mark(
    refundId: string,
    status: RefundStatus,
    extra: { providerRefundId?: string; reason?: string },
  ): Promise<RefundStatus> {
    await this.db.transaction(async (tx) => {
      const now = new Date();
      const [row] = await tx
        .update(refunds)
        .set({
          status,
          ...(extra.providerRefundId ? { providerRefundId: extra.providerRefundId } : {}),
          ...(extra.reason ? { reason: extra.reason } : {}),
          ...(status === 'refunded' ? { completedAt: now } : {}),
          updatedAt: now,
        })
        .where(eq(refunds.id, refundId))
        .returning();
      if (status === 'refunded' && row) await settleReturnAfterRefund(tx, this.orders, row, null);
    });
    return status;
  }

  private async load(market: MarketRecord, refundId: string) {
    if (!/^[0-9a-f-]{36}$/.test(refundId)) throw new NotFoundException('Refund not found');
    const [row] = await this.db
      .select({
        refund: refunds,
        order: { id: orders.id, number: orders.number, market: orders.market },
      })
      .from(refunds)
      .innerJoin(orders, eq(orders.id, refunds.orderId))
      .where(and(eq(refunds.id, refundId), eq(orders.market, market.code)))
      .limit(1);
    if (!row) throw new NotFoundException('Refund not found');
    return row;
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.upsertJobScheduler(
      'sweep',
      { every: REFUND_SWEEP_EVERY_MS },
      { name: 'sweep' },
    );
    this.worker = new Worker<RefundJob>(
      REFUNDS_QUEUE_NAME,
      async (job: Job<RefundJob>) => {
        if (job.name === 'sweep') {
          const n = await this.sweep();
          if (n > 0) this.log.log({ retried: n }, 'refund sweep');
          return;
        }
        if (job.data.refundId) {
          const status = await this.process(job.data.refundId);
          this.log.log({ refundId: job.data.refundId, status }, 'refund job');
        }
      },
      { connection: this.connection, prefix: this.prefix, concurrency: 2 },
    );
    this.worker.on('error', (err) => this.log.error({ err }, 'refunds worker error'));
    this.worker.on('failed', (job, err) =>
      this.log.error({ jobId: job?.id, err }, 'refund job failed'),
    );
  }

  async onApplicationShutdown(): Promise<void> {
    await this.worker?.close();
  }
}
