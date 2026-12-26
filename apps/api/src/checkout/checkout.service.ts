import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { taxTotal } from '@kapda/catalog';
import type { OrderItemView, OrderView, RefundView } from '@kapda/catalog';
import { and, desc, eq, inArray } from 'drizzle-orm';
import type Redis from 'ioredis';

import { canCancel } from '../cancellation/can-cancel';
import { CartService } from '../cart/cart.service';
import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/db.module';
import {
  couponRedemptions,
  coupons,
  payments,
  products,
  refunds,
  shipments,
  variants,
} from '../db/schema';
import type { OrderStatus, RefundRow, ShipmentRow } from '../db/schema';
import { toShipmentView } from '../fulfilment/shipment-view';
import { InventoryService, SoldOutError } from '../inventory/inventory.service';
import { InvoicesService } from '../invoices/invoices.service';
import type { MarketRecord } from '../market/market.types';
import { AddressesService } from '../me/addresses.service';
import { OrdersService } from '../orders/orders.service';
import type { OrderWithItems } from '../orders/orders.service';
import { PaymentTimeoutService } from '../payments/payment-timeout.service';
import { REDIS } from '../redis/redis.module';
import { ReturnsService } from '../returns/returns.service';
import type { ReturnWithItems } from '../returns/return-rules';
import { codLimitExceeded } from '../serviceability/cod-rules';
import { deliveryWindow } from '../serviceability/serviceability.logic';
import { ServiceabilityService } from '../serviceability/serviceability.service';
import type { PlaceOrderBody } from './dto/place-order.body';

/** How long an unpaid online order keeps its stock (docs/03-app-flow.md). */
export const PENDING_PAYMENT_MINUTES = 30;
const IDEMPOTENCY_TTL_SECONDS = 24 * 60 * 60;

@Injectable()
export class CheckoutService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly cart: CartService,
    private readonly addresses: AddressesService,
    private readonly serviceability: ServiceabilityService,
    private readonly inventory: InventoryService,
    private readonly orders: OrdersService,
    private readonly timeouts: PaymentTimeoutService,
    private readonly invoices: InvoicesService,
    private readonly returns: ReturnsService,
  ) {}

  /**
   * Places an order from the account cart (CHK-1, STK-3, STK-4). The cart is re-priced on the
   * server, the address is snapshotted, stock is reserved in the same transaction as the order
   * row, and the same Idempotency-Key returns the same order instead of a second one.
   */
  async place(
    userId: string,
    market: MarketRecord,
    body: PlaceOrderBody,
    idempotencyKey: string,
  ): Promise<{ order: OrderView; created: boolean }> {
    const idemKey = `idem:orders:${userId}:${idempotencyKey}`;
    const claimed = await this.redis.set(idemKey, 'pending', 'EX', IDEMPOTENCY_TTL_SECONDS, 'NX');
    if (claimed !== 'OK') {
      const existing = await this.redis.get(idemKey);
      if (!existing || existing === 'pending') {
        throw new ConflictException('This order is already being placed');
      }
      const order = await this.orders.findForUser(existing, userId);
      if (!order) throw new NotFoundException('Order not found');
      return { order: await this.view(order, market), created: false };
    }

    try {
      const order = await this.create(userId, market, body);
      await this.redis.set(idemKey, order.id, 'EX', IDEMPOTENCY_TTL_SECONDS);
      return { order: await this.view(order, market), created: true };
    } catch (err) {
      await this.redis.del(idemKey);
      throw err;
    }
  }

  async get(userId: string, market: MarketRecord, orderId: string): Promise<OrderView> {
    if (!/^[0-9a-f-]{36}$/.test(orderId)) throw new NotFoundException('Order not found');
    const order = await this.orders.findForUser(orderId, userId);
    if (!order) throw new NotFoundException('Order not found');
    return this.view(order, market);
  }

  /** The same view staff see in the support console; the caller has checked the market. */
  viewForStaff(order: OrderWithItems, market: MarketRecord): Promise<OrderView> {
    return this.view(order, market);
  }

  async list(userId: string, market: MarketRecord): Promise<OrderView[]> {
    const list = await this.orders.listForUser(userId);
    const ids = list.map((o) => o.id);
    const [parcels, money, rets] = await Promise.all([
      this.forwardShipments(ids),
      this.refundsFor(ids),
      this.returns.returnsFor(ids),
    ]);
    const pickups = await this.returns.pickupsFor([...rets.values()].flat());
    return Promise.all(
      list.map((o) =>
        this.render(
          o,
          market,
          parcels.get(o.id) ?? null,
          money.get(o.id) ?? [],
          rets.get(o.id) ?? [],
          pickups,
        ),
      ),
    );
  }

  private async create(
    userId: string,
    market: MarketRecord,
    body: PlaceOrderBody,
  ): Promise<OrderWithItems> {
    const address = await this.addresses.get(userId, body.addressId);
    const cart = await this.cart.get(userId, market);
    if (cart.lines.length === 0) {
      throw new UnprocessableEntityException(problem('empty_cart', 'Your bag is empty'));
    }
    if (cart.coupon && !cart.coupon.applied) {
      throw new UnprocessableEntityException(
        problem('coupon_rejected', 'The coupon cannot be used on this order'),
      );
    }

    const place = await this.serviceability.lookup(market, {
      postal: address.postalCode ?? undefined,
      region: address.region,
    });
    if (!place.serviceable) {
      throw new UnprocessableEntityException(
        problem('not_serviceable', 'We do not deliver to this address yet'),
      );
    }
    if (body.paymentMethod === 'cod' && !place.codAvailable) {
      throw new UnprocessableEntityException(
        problem('cod_unavailable', 'Cash on delivery is not available for this address'),
      );
    }
    if (
      body.paymentMethod === 'cod' &&
      codLimitExceeded(market.codMaxOrderValue, cart.totals.total)
    ) {
      throw new UnprocessableEntityException({
        ...problem('cod_limit', 'This order is too large for cash on delivery'),
        maxOrderValue: market.codMaxOrderValue,
      });
    }

    const tax = taxTotal(
      cart.lines.map((l) => ({ unitPrice: l.unitPrice, quantity: l.quantity })),
      market,
    );
    const status: OrderStatus = body.paymentMethod === 'cod' ? 'placed' : 'pending_payment';
    const now = new Date();
    const expiresAt =
      status === 'pending_payment'
        ? new Date(now.getTime() + PENDING_PAYMENT_MINUTES * 60_000)
        : null;
    const warehouse = await this.inventory.warehouseFor(market.code);
    const { id: _addressId, isDefault: _isDefault, ...snapshot } = address;
    const couponCode = cart.coupon?.applied ? cart.coupon.code : null;

    let order: OrderWithItems;
    try {
      order = await this.db.transaction(async (tx) => {
        const created = await this.orders.insert(
          tx,
          {
            userId,
            market: market.code,
            warehouseId: warehouse.id,
            currency: market.currency,
            addressSnapshot: snapshot,
            status,
            paymentMethod: body.paymentMethod,
            totalMrp: cart.totals.totalMrp,
            productDiscount: cart.totals.productDiscount,
            couponDiscount: cart.totals.couponDiscount,
            deliveryFee: cart.totals.deliveryFee,
            taxTotal: tax.taxTotal,
            total: cart.totals.total,
            couponCode,
            placedAt: status === 'placed' ? now : null,
          },
          cart.lines.map((l, i) => ({
            variantId: l.variantId,
            titleSnapshot: l.title,
            size: l.size,
            colour: l.colour,
            quantity: l.quantity,
            unitPrice: l.unitPrice,
            unitMrp: l.unitMrp,
            taxRateBp: tax.lines[i]!.rateBp,
            taxAmount: tax.lines[i]!.tax,
          })),
          userId,
        );
        await this.inventory.reserve(tx, {
          orderId: created.id,
          warehouseId: warehouse.id,
          lines: cart.lines.map((l) => ({ variantId: l.variantId, qty: l.quantity })),
          actorId: userId,
          expiresAt,
        });
        if (body.paymentMethod === 'cod') {
          // Cash is collected at the door; the courier's remittance marks it captured (T4.1).
          await tx.insert(payments).values({
            orderId: created.id,
            provider: 'cod',
            amount: cart.totals.total,
            currency: market.currency,
            status: 'created',
          });
        }
        if (couponCode) {
          const [coupon] = await tx
            .select({ id: coupons.id })
            .from(coupons)
            .where(and(eq(coupons.market, market.code), eq(coupons.code, couponCode)));
          if (coupon) {
            await tx
              .insert(couponRedemptions)
              .values({ couponId: coupon.id, userId, orderId: created.id });
          }
        }
        return created;
      });
    } catch (err) {
      if (err instanceof SoldOutError) {
        throw new UnprocessableEntityException({
          ...problem('sold_out', 'Just sold out'),
          variantIds: err.variantIds,
        });
      }
      throw err;
    }

    // Outside the transaction: the clock starts only once the order exists.
    if (expiresAt) {
      await this.timeouts.schedule(order.id, PENDING_PAYMENT_MINUTES * 60_000);
    }
    // The bag became an order; a failure here would only leave a stale bag behind.
    await this.cart.clear(userId);
    if (status === 'placed') this.invoices.issueLater(order.id);
    return order;
  }

  private async view(order: OrderWithItems, market: MarketRecord): Promise<OrderView> {
    const [parcels, money, rets] = await Promise.all([
      this.forwardShipments([order.id]),
      this.refundsFor([order.id]),
      this.returns.returnsFor([order.id]),
    ]);
    const mine = rets.get(order.id) ?? [];
    const pickups = await this.returns.pickupsFor(mine);
    return this.render(
      order,
      market,
      parcels.get(order.id) ?? null,
      money.get(order.id) ?? [],
      mine,
      pickups,
    );
  }

  private async forwardShipments(orderIds: string[]): Promise<Map<string, ShipmentRow>> {
    const out = new Map<string, ShipmentRow>();
    if (orderIds.length === 0) return out;
    const rows = await this.db
      .select()
      .from(shipments)
      .where(and(eq(shipments.kind, 'forward'), inArray(shipments.orderId, orderIds)));
    for (const row of rows) out.set(row.orderId, row);
    return out;
  }

  private async refundsFor(orderIds: string[]): Promise<Map<string, RefundRow[]>> {
    const out = new Map<string, RefundRow[]>();
    if (orderIds.length === 0) return out;
    const rows = await this.db
      .select()
      .from(refunds)
      .where(inArray(refunds.orderId, orderIds))
      .orderBy(desc(refunds.createdAt));
    for (const row of rows) out.set(row.orderId, [...(out.get(row.orderId) ?? []), row]);
    return out;
  }

  /** Which product each variant belongs to, so the client can offer sibling sizes for an exchange. */
  private async productSlugs(variantIds: string[]): Promise<Map<string, string>> {
    if (variantIds.length === 0) return new Map();
    const rows = await this.db
      .select({ variantId: variants.id, slug: products.slug })
      .from(variants)
      .innerJoin(products, eq(products.id, variants.productId))
      .where(inArray(variants.id, variantIds));
    return new Map(rows.map((r) => [r.variantId, r.slug]));
  }

  private async render(
    order: OrderWithItems,
    market: MarketRecord,
    parcel: ShipmentRow | null,
    money: RefundRow[],
    rets: ReturnWithItems[],
    pickups: Map<string, ShipmentRow>,
  ): Promise<OrderView> {
    const returnFacts = await this.returns.summarise(order, market, parcel, rets, pickups);
    const slugs = await this.productSlugs(order.items.map((i) => i.variantId));
    const items: OrderItemView[] = order.items.map((i) => ({
      id: i.id,
      variantId: i.variantId,
      productSlug: slugs.get(i.variantId) ?? '',
      title: i.titleSnapshot,
      size: i.size,
      colour: i.colour,
      quantity: i.quantity,
      unitPrice: i.unitPrice,
      unitMrp: i.unitMrp,
      taxRateBp: i.taxRateBp,
      taxAmount: i.taxAmount,
    }));
    const onItsWay =
      order.status === 'pending_payment' || order.status === 'placed' || order.status === 'packed';
    return {
      id: order.id,
      number: order.number,
      market: order.market,
      currency: order.currency.trim() as OrderView['currency'],
      status: order.status,
      paymentMethod: order.paymentMethod,
      totals: {
        totalMrp: order.totalMrp,
        productDiscount: order.productDiscount,
        couponDiscount: order.couponDiscount,
        deliveryFee: order.deliveryFee,
        taxTotal: order.taxTotal,
        total: order.total,
      },
      couponCode: order.couponCode,
      address: order.addressSnapshot,
      items,
      placedAt: order.placedAt?.toISOString() ?? null,
      createdAt: order.createdAt.toISOString(),
      expectedDelivery: onItsWay
        ? deliveryWindow(order.placedAt ?? order.createdAt, {
            min: market.deliveryDaysMin,
            max: market.deliveryDaysMax,
          })
        : null,
      shipment: parcel ? toShipmentView(parcel) : null,
      canCancel: canCancel(order.status),
      refunds: money.map(toRefundView),
      ...returnFacts,
    };
  }
}

function toRefundView(row: RefundRow): RefundView {
  return {
    id: row.id,
    amount: row.amount,
    currency: row.currency.trim() as RefundView['currency'],
    method: row.method,
    status: row.status,
    returnId: row.returnId,
    needsPayoutDetails:
      row.method !== 'original' && row.payoutDetails === null && row.status === 'pending',
    completedAt: row.completedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

function problem(code: string, message: string) {
  return { statusCode: 422, error: 'Unprocessable Entity', code, message };
}
