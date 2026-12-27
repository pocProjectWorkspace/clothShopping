import type { BagTotals } from './pricing.js';
import type { FromPrice } from './query.js';
import type {
  AddressRules,
  Banner,
  CouponRule,
  Currency,
  MarketCode,
  MediaItem,
  OnlinePaymentMethod,
  SizeChart,
} from './types.js';

/**
 * Response shapes of the kapda API, shared by the server that produces them and the web and
 * mobile clients that render them. Clients never compute prices: every amount here is final,
 * in the market's minor units, with its currency.
 */

export interface CategoryView {
  id: string;
  slug: string;
  name: string;
  image: string;
  position: number;
}

/** A listing card. */
export interface ProductSummaryView {
  id: string;
  slug: string;
  title: string;
  categorySlug: string;
  rating: number;
  ratingCount: number;
  image: MediaItem;
  price: FromPrice;
  /** Some size can still be bought: on hand minus reserved in this market's warehouse. */
  inStock: boolean;
}

export interface VariantView {
  id: string;
  sku: string;
  size: string;
  colour: string;
  price: { amount: number; mrp: number; currency: Currency; discountPercent: number };
  inStock: boolean;
}

export interface ProductDetailView extends Omit<ProductSummaryView, 'image'> {
  description: string;
  category: { slug: string; name: string };
  attributes: Record<string, string>;
  trueToSizePct: number;
  media: MediaItem[];
  variants: VariantView[];
  sizeChart: SizeChart | null;
  delivery: { minDays: number; maxDays: number };
  codAvailable: boolean;
  freeDelivery: boolean;
  returnWindowDays: number;
  coupon: CouponRule | null;
}

export interface PageView<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface FacetBucket {
  value: string;
  count: number;
}

export interface SearchFacets {
  sizes: FacetBucket[];
  colours: FacetBucket[];
  fabrics: FacetBucket[];
  price: { min: number; max: number; currency: Currency } | null;
  ratings: { min: number; count: number }[];
}

export interface SearchResult extends PageView<ProductSummaryView> {
  facets: SearchFacets;
}

export interface Suggestions {
  products: { slug: string; title: string }[];
  categories: { slug: string; name: string }[];
}

export interface PricedLine {
  variantId: string;
  productId: string;
  productSlug: string;
  title: string;
  size: string;
  colour: string;
  quantity: number;
  unitPrice: number;
  unitMrp: number;
  lineTotal: number;
  image: MediaItem;
}

export type CouponOutcome =
  | { code: string; applied: true; discount: number }
  | { code: string; applied: false; reason: 'unknown' | 'expired' | 'limit_reached' }
  | { code: string; applied: false; reason: 'below_min_order'; minOrder: number };

export interface PricedCart {
  market: MarketCode;
  totals: BagTotals;
  lines: PricedLine[];
  coupon: CouponOutcome | null;
}

/** A signed-in shopper's cart, priced like POST /cart/price. */
export interface CartView extends PricedCart {
  /** Variant ids dropped from the cart because they are no longer sold in this market. */
  removed: string[];
  /** Guest-bag variant ids a merge could not take, for the same reason. */
  skipped?: string[];
}

/** Answer to GET /serviceability: can we deliver there, when, and is cash on delivery on. */
export interface ServiceabilityView {
  market: MarketCode;
  location: { postal: string } | { region: string };
  serviceable: boolean;
  codAvailable: boolean;
  /** The market's cap on cash collected at the door, in minor units; null means none. */
  codMaxOrderValue: number | null;
  etaDays: { min: number; max: number } | null;
  /** Calendar dates (YYYY-MM-DD) the parcel should arrive between. */
  deliveryWindow: { from: string; to: string } | null;
  courier: string | null;
}

export type OrderStatusView =
  | 'pending_payment'
  | 'placed'
  | 'packed'
  | 'shipped'
  | 'delivered'
  | 'cancelled'
  | 'rto'
  | 'return_requested'
  | 'closed';

export interface OrderItemView {
  id: string;
  variantId: string;
  /** The product the variant belongs to, so a client can offer sibling sizes for an exchange. */
  productSlug: string;
  title: string;
  size: string;
  colour: string;
  quantity: number;
  unitPrice: number;
  unitMrp: number;
  taxRateBp: number;
  taxAmount: number;
}

/** The delivery address as it was when the order was placed. */
export interface OrderAddressView {
  name: string;
  phone: string;
  line1: string;
  line2?: string | null;
  landmark?: string | null;
  area?: string | null;
  city: string;
  region: string;
  postalCode?: string | null;
}

/** An order as the shopper sees it (GET /orders, POST /orders). Money in minor units of `currency`. */
export interface OrderView {
  id: string;
  number: string;
  market: MarketCode;
  currency: Currency;
  status: OrderStatusView;
  paymentMethod: 'cod' | 'online';
  totals: {
    totalMrp: number;
    productDiscount: number;
    couponDiscount: number;
    deliveryFee: number;
    taxTotal: number;
    total: number;
  };
  couponCode: string | null;
  address: OrderAddressView;
  items: OrderItemView[];
  placedAt: string | null;
  createdAt: string;
  /** Calendar dates the parcel should arrive between, while the order is on its way to dispatch. */
  expectedDelivery: { from: string; to: string } | null;
  /** The forward parcel once the warehouse has packed the order. */
  shipment: ShipmentView | null;
  /** Whether the shopper may still cancel (before dispatch). The server decides; the client renders. */
  canCancel: boolean;
  /** Money on its way back to the shopper, newest first. */
  refunds: RefundView[];
  /** Return and exchange requests on this order, newest first. */
  returns: ReturnView[];
  /** Whether another return may start: delivered, inside the window, with units left. */
  canReturn: boolean;
  /** End of the return window, once the parcel has been delivered. */
  returnableUntil: string | null;
}

/** Who placed the order, as support sees it (ADM-2). */
export interface AdminOrderCustomerView {
  id: string;
  phone: string | null;
  name: string | null;
  email: string | null;
}

/** One row of the support console's order search. */
export interface AdminOrderSummaryView {
  id: string;
  number: string;
  status: OrderStatusView;
  paymentMethod: 'cod' | 'online';
  total: number;
  currency: Currency;
  itemCount: number;
  placedAt: string | null;
  createdAt: string;
  customer: AdminOrderCustomerView;
}

/** One status change from `order_events`. */
export interface OrderEventView {
  fromStatus: OrderStatusView | null;
  toStatus: OrderStatusView;
  actorId: string | null;
  reason: string | null;
  at: string;
}

/** The shopper's order view plus what support needs: the customer and the full timeline. */
export interface AdminOrderView extends OrderView {
  customer: AdminOrderCustomerView;
  events: OrderEventView[];
}

/**
 * The request market's rules for shoppers, from GET /market (T6.1a). Fees, delivery days, COD
 * and the return window come from the market record the console edits; the rest is fixed.
 */
export interface MarketView {
  code: MarketCode;
  name: string;
  currency: Currency;
  locale: string;
  dialCode: string;
  address: AddressRules;
  taxKind: 'gst' | 'vat';
  deliveryFee: number;
  freeDeliveryThreshold: number;
  returnWindowDays: number;
  codAvailable: boolean;
  codMaxOrderValue: number | null;
  deliveryDays: { min: number; max: number };
  defaultLocation: string;
  onlinePaymentMethods: OnlinePaymentMethod[];
}

/** One staff action from the audit log (T5.10). The actor's phone is masked to its last four digits. */
export interface AuditEntryView {
  id: string;
  actor: { id: string; name: string | null; phone: string | null };
  action: string;
  entity: string;
  entityId: string;
  before: unknown;
  after: unknown;
  ip: string | null;
  at: string;
}

/** A page of the audit log plus every entity name seen, for the console's filter. */
export interface AuditPageView extends PageView<AuditEntryView> {
  entities: string[];
}

/** A coupon as the console edits it (T5.9b). Money in minor units; `value` is whole percent for percent coupons. */
export interface CouponView {
  id: string;
  market: MarketCode;
  code: string;
  kind: 'flat' | 'percent';
  value: number;
  maxDiscount: number | null;
  minOrder: number;
  startsAt: string | null;
  endsAt: string | null;
  usageLimit: number | null;
  perUserLimit: number | null;
  active: boolean;
  /** Redemptions so far. */
  uses: number;
  createdAt: string;
  updatedAt: string;
}

/** The market's fees and switches that admins may change (T5.9b). Money in minor units. */
export interface MarketSettingsView {
  code: MarketCode;
  currency: Currency;
  deliveryFee: number;
  freeDeliveryThreshold: number;
  returnWindowDays: number;
  codAvailable: boolean;
  codMaxOrderValue: number | null;
  codExcludedLocations: string[];
  deliveryDaysMin: number;
  deliveryDaysMax: number;
  /** `target`: products, variants and images arrive from the source market and are read-only here (T6.4b). */
  catalogueSync: 'off' | 'source' | 'target';
}

/** Home page content (T5.9a). A block is a hero banner or a curated collection, per market. */
export type CmsPlacement = 'hero' | 'collection';

export interface HeroPayload {
  eyebrow: string;
  title: string;
  cta: string;
  href: string;
}

export interface CollectionPayload {
  title: string;
  /** Where "See all" goes, if anywhere. */
  href: string | null;
  /** Products in display order; only those sold in the market are shown. */
  productIds: string[];
}

export type CmsPayload = HeroPayload | CollectionPayload;

export interface CmsBlockView {
  id: string;
  market: MarketCode;
  placement: CmsPlacement;
  payload: CmsPayload;
  startsAt: string | null;
  endsAt: string | null;
  position: number;
  /** Whether shoppers see it right now (inside its schedule). */
  live: boolean;
  createdAt: string;
  updatedAt: string;
}

/** What the shopper home page renders: `GET /home`. */
export interface HomeView {
  banners: Banner[];
  collections: {
    id: string;
    title: string;
    href: string | null;
    products: ProductSummaryView[];
  }[];
}

export type ReturnReasonView =
  'size_fit' | 'damaged' | 'defective' | 'not_as_described' | 'wrong_item' | 'changed_mind';

/** A return or exchange request and where it stands. */
export interface ReturnView {
  id: string;
  kind: 'return' | 'exchange';
  status: 'requested' | 'approved' | 'picked_up' | 'received' | 'refunded' | 'rejected';
  reason: ReturnReasonView;
  note: string | null;
  photoCount: number;
  items: {
    orderItemId: string;
    quantity: number;
    replacementVariantId: string | null;
    /** What the warehouse found, once received. */
    condition: 'good' | 'damaged' | null;
  }[];
  /** The reverse pickup once support has approved. */
  pickup: ShipmentView | null;
  /** Staff's note when rejecting. */
  decisionNote: string | null;
  /** For an exchange: the replacement order placed once the parcel was back. */
  exchangeOrderId: string | null;
  requestedAt: string;
  resolvedAt: string | null;
}

/** What support and the warehouse see of a return. */
export interface AdminReturnView extends ReturnView {
  orderId: string;
  orderNumber: string;
  market: MarketCode;
}

/** A refund owed or sent for an order. */
export interface RefundView {
  id: string;
  amount: number;
  currency: Currency;
  method: 'original' | 'bank' | 'wallet';
  status: 'pending' | 'processing' | 'refunded' | 'failed';
  /** Set when the refund settles a return rather than a cancellation. */
  returnId: string | null;
  /** True while a bank or wallet refund waits for the shopper's account details. */
  needsPayoutDetails: boolean;
  completedAt: string | null;
  createdAt: string;
}

/** Stock of one variant in the market's warehouse, as the console's Inventory screen lists it (T5.3b). */
export interface StockLevelView {
  variantId: string;
  sku: string;
  productId: string;
  productTitle: string;
  size: string;
  colour: string;
  onHand: number;
  reserved: number;
  available: number;
  binLocation: string | null;
  reorderPoint: number;
  reorderQty: number;
  /** Weighted average cost in minor units. */
  avgCost: number;
  /** Available stock is at or below the reorder point (when one is set). */
  low: boolean;
  updatedAt: string;
}

export const STOCK_ADJUSTMENT_REASONS = [
  'damaged',
  'lost',
  'found',
  'sample',
  'write_off',
  'count_correction',
  'other',
] as const;
export type StockAdjustmentReason = (typeof STOCK_ADJUSTMENT_REASONS)[number];
export type StockAdjustmentStatus = 'applied' | 'pending' | 'approved' | 'rejected';

/** A manual stock adjustment request (STK-7). Small ones are applied at once; large ones wait for a second admin. */
export interface StockAdjustmentView {
  id: string;
  variantId: string;
  sku: string;
  productTitle: string;
  size: string;
  colour: string;
  delta: number;
  reason: StockAdjustmentReason;
  note: string | null;
  /** |delta| × weighted average cost at request time, minor units. */
  value: number;
  currency: Currency;
  status: StockAdjustmentStatus;
  requestedBy: string;
  decidedBy: string | null;
  decisionNote: string | null;
  createdAt: string;
  decidedAt: string | null;
}

/** A supplier the store buys from (STK-5). Contact details are business data, free-form. */
export interface SupplierContact {
  person?: string;
  email?: string;
  phone?: string;
  address?: string;
}
export interface SupplierView {
  id: string;
  name: string;
  contact: SupplierContact;
  taxId: string | null;
  currency: Currency;
  active: boolean;
  createdAt: string;
}

export type PurchaseOrderStatus = 'draft' | 'sent' | 'partly_received' | 'received' | 'cancelled';

export interface PurchaseOrderLineView {
  id: string;
  variantId: string;
  sku: string;
  barcode: string | null;
  productTitle: string;
  size: string;
  colour: string;
  qtyOrdered: number;
  qtyReceived: number;
  /** Per unit, minor units of the PO's currency. */
  unitCost: number;
}

export interface PurchaseOrderSummaryView {
  id: string;
  number: string;
  supplierId: string;
  supplierName: string;
  status: PurchaseOrderStatus;
  currency: Currency;
  /** YYYY-MM-DD or null. */
  expectedAt: string | null;
  /** Σ qty ordered × unit cost, minor units. */
  totalCost: number;
  lineCount: number;
  unitsOrdered: number;
  unitsReceived: number;
  /** True when the order was closed with less than ordered (STK-6). */
  closedShort: boolean;
  /** Units ordered but never received, once the order is complete. */
  unitsShort: number;
  createdAt: string;
}

/** One delivery against a purchase order (STK-6). Each line went through the inventory service. */
export interface GoodsReceiptLineView {
  poLineId: string;
  variantId: string;
  sku: string;
  qty: number;
}
export interface GoodsReceiptView {
  id: string;
  purchaseOrderId: string;
  receivedBy: string;
  receivedAt: string;
  note: string | null;
  lines: GoodsReceiptLineView[];
}

export interface PurchaseOrderView extends PurchaseOrderSummaryView {
  note: string | null;
  lines: PurchaseOrderLineView[];
}

/** A low-stock or out-of-stock alert (STK-10), with the SKU's current numbers. */
export type StockAlertKind = 'low' | 'out';
export interface StockAlertView {
  id: string;
  variantId: string;
  sku: string;
  productTitle: string;
  size: string;
  colour: string;
  kind: StockAlertKind;
  /** Available units now (on hand − reserved). */
  available: number;
  reorderPoint: number;
  reorderQty: number;
  openedAt: string;
  resolvedAt: string | null;
}

/** What a stock count covers (STK-8). */
export type StockCountScope =
  { kind: 'full' } | { kind: 'bin'; bin: string } | { kind: 'category'; categoryId: string };
export type StockCountStatus = 'open' | 'submitted' | 'approved' | 'cancelled';

export interface StockCountLineView {
  variantId: string;
  sku: string;
  productTitle: string;
  size: string;
  colour: string;
  binLocation: string | null;
  /** On hand when the count was opened. */
  expected: number;
  counted: number | null;
  /** Who entered the counted quantity. */
  countedBy: string | null;
  /** counted − expected, null until counted. */
  difference: number | null;
}

export interface StockCountSummaryView {
  id: string;
  scope: StockCountScope;
  status: StockCountStatus;
  createdBy: string;
  submittedBy: string | null;
  approvedBy: string | null;
  createdAt: string;
  submittedAt: string | null;
  approvedAt: string | null;
  lineCount: number;
  countedLines: number;
  /** Lines whose counted quantity differs from the expected one. */
  differences: number;
}

export interface StockCountView extends StockCountSummaryView {
  lines: StockCountLineView[];
}

/** A variant as the console edits it: every field, live or not, with prices per market. */
export interface AdminVariantView {
  id: string;
  sku: string;
  size: string;
  colour: string;
  weightG: number;
  barcode: string | null;
  active: boolean;
  position: number;
  /** Minor units per market; a market without a row has no price yet and cannot be sold there. */
  prices: Partial<Record<MarketCode, { price: number; mrp: number }>>;
}

/** A product as the console edits it (T5.2a). Shoppers see `ProductDetailView` instead. */
export interface AdminProductView {
  id: string;
  slug: string;
  title: string;
  description: string;
  categoryId: string;
  categorySlug: string;
  attributes: Record<string, string>;
  status: 'draft' | 'live' | 'archived';
  markets: Partial<
    Record<MarketCode, { active: boolean; freeDelivery: boolean; codAvailable: boolean }>
  >;
  media: { id: string; src: string; alt: string; position: number }[];
  variants: AdminVariantView[];
  createdAt: string;
  updatedAt: string;
}

/** One order waiting to be packed, as the warehouse queue lists it (oldest promised date first). */
/** One line of a pick list, sorted by bin (FUL-1). */
export interface PickListLineView {
  orderItemId: string;
  variantId: string;
  sku: string;
  barcode: string | null;
  title: string;
  size: string;
  colour: string;
  quantity: number;
  bin: string | null;
}

/** What the packer sees for one order: the lines by bin and, once packed, the parcel. */
export interface PickListView {
  orderId: string;
  number: string;
  status: OrderStatusView;
  paymentMethod: 'cod' | 'online';
  placedAt: string;
  promisedBy: string;
  lines: PickListLineView[];
  shipment: ShipmentView | null;
}

/** A packed parcel waiting to go out with its courier. */
export interface HandoverParcelView {
  shipmentId: string;
  orderId: string;
  number: string;
  courier: string;
  awb: string;
  paymentMethod: 'cod' | 'online';
  /** Cash the courier collects on delivery, 0 for prepaid orders. */
  codAmount: number;
  currency: string;
  packedAt: string;
}

/** The manifest signed by the courier at pickup (FUL-1). */
export interface CourierHandoverView {
  id: string;
  courier: string;
  parcelCount: number;
  handedAt: string;
  handedBy: string;
  parcels: HandoverParcelView[];
}

export interface WarehouseQueueEntryView {
  id: string;
  number: string;
  placedAt: string;
  promisedBy: string;
  paymentMethod: 'cod' | 'online';
  itemCount: number;
  total: number;
  currency: string;
}

/** What finance sees of a refund. Payout details are shown here and nowhere else. */
export interface AdminRefundView extends RefundView {
  orderId: string;
  orderNumber: string;
  market: MarketCode;
  reason: string | null;
  providerRefundId: string | null;
  payoutDetails:
    | { kind: 'bank'; accountName: string; accountNumber: string; bankCode: string | null }
    | { kind: 'wallet'; provider: string; handle: string }
    | null;
  payoutReference: string | null;
  updatedAt: string;
}

/** Refund reconciliation for a date range: what is owed, in flight, paid and stuck. */
/** Inventory reports (STK-12). Values are at weighted average cost, minor units. */
export interface StockReportView {
  market: MarketCode;
  currency: Currency;
  generatedAt: string;
  totals: { skus: number; onHand: number; reserved: number; available: number; value: number };
  byCategory: {
    categoryId: string | null;
    name: string;
    skus: number;
    onHand: number;
    reserved: number;
    value: number;
  }[];
}

export interface MovementsReportView {
  market: MarketCode;
  currency: Currency;
  from: string;
  to: string;
  /** Units are absolute; value is units × unit cost, or the SKU's average cost when none was recorded. */
  byType: Record<string, { count: number; units: number; value: number }>;
  byDay: { day: string; type: string; count: number; units: number; value: number }[];
}

export interface SlowMoversReportView {
  market: MarketCode;
  currency: Currency;
  days: number;
  items: {
    variantId: string;
    sku: string;
    productTitle: string;
    size: string;
    colour: string;
    onHand: number;
    value: number;
    lastSaleAt: string | null;
    lastReceiptAt: string | null;
  }[];
}

export interface SellThroughReportView {
  market: MarketCode;
  from: string;
  to: string;
  totals: { sold: number; onHand: number; sellThroughBp: number };
  /** sellThroughBp = sold ÷ (sold + on hand), in basis points. */
  items: {
    productId: string;
    title: string;
    sold: number;
    onHand: number;
    sellThroughBp: number;
  }[];
}

export interface AgeingReportView {
  market: MarketCode;
  currency: Currency;
  /** Age counts from the SKU's last receipt; stock never received is in the oldest bucket. */
  buckets: {
    label: '0-30' | '31-60' | '61-90' | '90+';
    skus: number;
    onHand: number;
    value: number;
  }[];
  /** The oldest stock first. */
  items: {
    variantId: string;
    sku: string;
    productTitle: string;
    onHand: number;
    value: number;
    ageDays: number;
    lastReceiptAt: string | null;
  }[];
}

/** Sales report (ADM-3): orders placed in the window, money in minor units. */
export interface SalesReportView {
  market: MarketCode;
  currency: Currency;
  from: string;
  to: string;
  totals: {
    /** Orders placed (any status but pending payment). */
    orders: number;
    units: number;
    /** Σ order total, including tax and delivery, before cancellations. */
    revenue: number;
    discounts: number;
    delivery: number;
    tax: number;
    cancelled: { orders: number; amount: number };
  };
  byDay: {
    day: string;
    orders: number;
    units: number;
    revenue: number;
    discounts: number;
    delivery: number;
    tax: number;
    cancelledOrders: number;
    cancelledAmount: number;
  }[];
  byStatus: Partial<Record<OrderStatusView, { orders: number; revenue: number }>>;
  byPaymentMethod: Record<'online' | 'cod', { orders: number; revenue: number }>;
  topProducts: { productId: string; title: string; units: number; revenue: number }[];
  /** Returns requested in the window, by outcome so far. */
  returns: {
    requested: number;
    approved: number;
    received: number;
    refunded: number;
    rejected: number;
  };
  /** Refunds created in the window. */
  refunds: { count: number; amount: number; refundedAmount: number };
}

export interface RefundReportView {
  market: MarketCode;
  currency: Currency;
  from: string;
  to: string;
  totals: Record<
    'pending' | 'processing' | 'refunded' | 'failed',
    { count: number; amount: number }
  >;
  byMethod: Record<'original' | 'bank' | 'wallet', { count: number; amount: number }>;
  items: AdminRefundView[];
}

/** A parcel booked with a courier; the shopper and the warehouse both see it. */
export interface ShipmentView {
  id: string;
  kind: 'forward' | 'return';
  courier: string;
  awb: string;
  status:
    | 'booked'
    | 'picked_up'
    | 'in_transit'
    | 'out_for_delivery'
    | 'delivered'
    | 'failed'
    | 'rto'
    | 'cancelled';
  /** Calendar date the courier should deliver by. */
  promisedBy: string | null;
  shippedAt: string | null;
  deliveredAt: string | null;
}

/** Answer to GET /orders/:id/invoice. The PDF streams from `pdfPath` with the shopper's token. */
export interface InvoiceView {
  id: string;
  number: string;
  kind: 'invoice' | 'credit_note';
  issuedAt: string;
  totals: {
    currency: string;
    subtotal: number;
    couponDiscount: number;
    deliveryFee: number;
    taxTotal: number;
    total: number;
  };
  pdfPath: string;
}

/** Answer to POST /orders/:id/pay: what the client needs to open the gateway's checkout. */
export interface PaymentIntentView {
  paymentId: string;
  provider: 'razorpay' | 'uae_gateway' | 'fake';
  providerOrderId: string;
  amount: number;
  currency: Currency;
  /** Public parameters for the gateway's client SDK or hosted page (key id, checkout URL). */
  client: Record<string, string>;
}

/** The signed-in shopper as the API shows them to themselves. */
export interface PublicUserView {
  id: string;
  phone: string | null;
  name: string | null;
  email: string | null;
  roles: string[];
}

/** Answer to POST /auth/verify and POST /auth/refresh. Web gets the refresh token as a cookie. */
export interface AuthSessionView {
  tokenType: 'Bearer';
  accessToken: string;
  expiresInSeconds: number;
  user: PublicUserView;
  isNew?: boolean;
  refreshToken?: string;
}

/** Error body every non-2xx answer carries (see HttpExceptionFilter). */
export interface ApiErrorBody {
  statusCode: number;
  error: string;
  message: string;
  requestId?: string;
  issues?: { path: (string | number)[]; message: string }[];
  [extra: string]: unknown;
}
