'use client';

import type {
  AdminProductView,
  AdminOrderSummaryView,
  AdminOrderView,
  AdminRefundView,
  CmsBlockView,
  PublicUserView,
  CouponView,
  AuditPageView,
  MarketSettingsView,
  CmsPlacement,
  AdminReturnView,
  CategoryView,
  MarketCode,
  Page,
  AgeingReportView,
  MovementsReportView,
  CourierHandoverView,
  HandoverParcelView,
  PickListView,
  RefundReportView,
  RefundView,
  ReturnView,
  SalesReportView,
  SellThroughReportView,
  SlowMoversReportView,
  StockReportView,
  ShipmentView,
  GoodsReceiptView,
  PurchaseOrderStatus,
  PurchaseOrderSummaryView,
  PurchaseOrderView,
  StockAdjustmentReason,
  StockAlertView,
  StockAdjustmentView,
  StockCountScope,
  StockCountSummaryView,
  StockCountView,
  StockLevelView,
  SupplierContact,
  SupplierView,
  WarehouseQueueEntryView,
} from '@kapda/catalog';

import { ApiError } from './api';
import { authedFetch } from './auth';

export const fetchQueue = async () =>
  (await authedFetch<{ items: WarehouseQueueEntryView[] }>('/v1/admin/warehouse/queue')).items;

export const fetchPickList = (orderId: string) =>
  authedFetch<PickListView>(`/v1/admin/orders/${orderId}/pick-list`);

/** With `scanned`, the API refuses (409 `scan_mismatch`) unless every unit was scanned. */
export const packOrder = (orderId: string, scanned?: string[]) =>
  authedFetch<ShipmentView>(`/v1/admin/orders/${orderId}/pack`, {
    method: 'POST',
    body: scanned ? { scanned } : {},
  });

export const fetchHandoverQueue = async () =>
  (await authedFetch<{ items: HandoverParcelView[] }>('/v1/admin/warehouse/handover')).items;

export const handOverParcels = (shipmentIds: string[]) =>
  authedFetch<CourierHandoverView>('/v1/admin/warehouse/handover', {
    method: 'POST',
    body: { shipmentIds },
  });

export const fetchHandover = (id: string) =>
  authedFetch<CourierHandoverView>(`/v1/admin/warehouse/handovers/${id}`);

// Home page content (T5.9a)

export const fetchCmsBlocks = async () =>
  (await authedFetch<{ items: CmsBlockView[] }>('/v1/admin/cms')).items;

export const createCmsBlock = (body: {
  placement: CmsPlacement;
  payload: Record<string, unknown>;
  startsAt?: string | null;
  endsAt?: string | null;
}) => authedFetch<CmsBlockView>('/v1/admin/cms', { method: 'POST', body });

export const updateCmsBlock = (
  id: string,
  body: {
    payload?: Record<string, unknown>;
    startsAt?: string | null;
    endsAt?: string | null;
    position?: number;
  },
) => authedFetch<CmsBlockView>(`/v1/admin/cms/${id}`, { method: 'PATCH', body });

export const deleteCmsBlock = (id: string) =>
  authedFetch<null>(`/v1/admin/cms/${id}`, { method: 'DELETE' });

export const reorderCmsBlocks = (placement: CmsPlacement, ids: string[]) =>
  authedFetch<CmsBlockView[]>('/v1/admin/cms/order', {
    method: 'PUT',
    body: { placement, ids },
  });

// Staff and audit (T5.10)

export const fetchStaff = async () =>
  (await authedFetch<{ items: PublicUserView[] }>('/v1/admin/staff')).items;

export const inviteStaff = (body: { phone: string; name?: string; roles: string[] }) =>
  authedFetch<PublicUserView>('/v1/admin/staff/invites', { method: 'POST', body });

export const updateStaffRoles = (id: string, roles: string[]) =>
  authedFetch<PublicUserView>(`/v1/admin/staff/${id}/roles`, { method: 'PATCH', body: { roles } });

export const fetchAuditLog = (query: Record<string, string | number | undefined>) => {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query))
    if (v !== undefined && v !== '') params.set(k, String(v));
  return authedFetch<AuditPageView>(`/v1/admin/audit?${params.toString()}`);
};

// Coupons and fees (T5.9b)

export const fetchMarketSettings = () => authedFetch<MarketSettingsView>('/v1/admin/market');

export const updateMarketSettings = (
  body: Partial<Omit<MarketSettingsView, 'code' | 'currency'>>,
) => authedFetch<MarketSettingsView>('/v1/admin/market', { method: 'PATCH', body });

export const fetchCoupons = async () =>
  (await authedFetch<{ items: CouponView[] }>('/v1/admin/coupons')).items;

export interface CouponBody {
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
}

export const createCoupon = (body: CouponBody) =>
  authedFetch<CouponView>('/v1/admin/coupons', { method: 'POST', body });

export const updateCoupon = (id: string, body: Partial<Omit<CouponBody, 'code' | 'kind'>>) =>
  authedFetch<CouponView>(`/v1/admin/coupons/${id}`, { method: 'PATCH', body });

// Support console: orders (T5.8)

export const fetchAdminOrders = (query: { q?: string; status?: string; pageSize?: number }) =>
  authedFetch<Page<AdminOrderSummaryView>>('/v1/admin/orders', {
    query: { q: query.q || undefined, status: query.status || undefined, pageSize: query.pageSize },
  });

export const fetchAdminOrder = (id: string) =>
  authedFetch<AdminOrderView>(`/v1/admin/orders/${id}`);

export const cancelOrderForShopper = (id: string, reason: string) =>
  authedFetch<{ id: string; number: string; status: string }>(`/v1/admin/orders/${id}/cancel`, {
    method: 'POST',
    body: { reason },
  });

export const refundOrder = (id: string, amount: number, reason: string) =>
  authedFetch<RefundView>(`/v1/admin/orders/${id}/refunds`, {
    method: 'POST',
    body: { amount, reason },
  });

export const raiseReturnForShopper = (
  id: string,
  body: {
    kind: 'return' | 'exchange';
    reason: string;
    note?: string;
    items: { orderItemId: string; quantity: number; replacementVariantId?: string }[];
  },
) => authedFetch<ReturnView>(`/v1/admin/orders/${id}/returns`, { method: 'POST', body });

/** Fetches a staff-only PDF with the session token and opens it in a new tab for printing. */
export async function openPdf(path: string): Promise<void> {
  const blob = await authedFetch<Blob>(path, { accept: 'blob' });
  const url = URL.createObjectURL(blob);
  window.open(url, '_blank', 'noopener');
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export const fetchReturns = async (status?: string) =>
  (
    await authedFetch<{ items: AdminReturnView[] }>('/v1/admin/returns', {
      query: { status: status || undefined },
    })
  ).items;

export const approveReturn = (id: string) =>
  authedFetch<AdminReturnView>(`/v1/admin/returns/${id}/approve`, { method: 'POST', body: {} });

export const rejectReturn = (id: string, note: string) =>
  authedFetch<AdminReturnView>(`/v1/admin/returns/${id}/reject`, {
    method: 'POST',
    body: { note },
  });

export const receiveReturn = (
  id: string,
  items: { orderItemId: string; condition: 'good' | 'damaged'; note?: string }[],
) =>
  authedFetch<AdminReturnView>(`/v1/admin/returns/${id}/receive`, {
    method: 'POST',
    body: { items },
  });

export const fetchRefunds = async (status?: string) =>
  (
    await authedFetch<{ items: AdminRefundView[] }>('/v1/admin/refunds', {
      query: { status: status || undefined },
    })
  ).items;

export const completeRefund = (id: string, reference: string) =>
  authedFetch<AdminRefundView>(`/v1/admin/refunds/${id}/complete`, {
    method: 'POST',
    body: { reference },
  });

export const fetchRefundReport = (from: string, to: string) =>
  authedFetch<RefundReportView>('/v1/admin/reports/refunds', { query: { from, to } });

// Inventory reports (T5.6b)

export const fetchStockReport = () => authedFetch<StockReportView>('/v1/admin/reports/stock');

export const fetchMovementsReport = (from: string, to: string, type?: string) =>
  authedFetch<MovementsReportView>('/v1/admin/reports/movements', {
    query: { from, to, type: type || undefined },
  });

export const fetchSlowMoversReport = (days: number) =>
  authedFetch<SlowMoversReportView>('/v1/admin/reports/slow-movers', { query: { days } });

export const fetchSellThroughReport = (from: string, to: string) =>
  authedFetch<SellThroughReportView>('/v1/admin/reports/sell-through', { query: { from, to } });

export const fetchAgeingReport = () => authedFetch<AgeingReportView>('/v1/admin/reports/ageing');

// Sales report (T5.6c)

export const fetchSalesReport = (from: string, to: string) =>
  authedFetch<SalesReportView>('/v1/admin/reports/sales', { query: { from, to } });

export const fetchSalesCsv = (from: string, to: string) =>
  authedFetch<string>('/v1/admin/reports/sales.csv', { query: { from, to }, accept: 'text' });

// Products (T5.2b)

export interface AdminProductsQuery {
  q?: string | undefined;
  status?: string | undefined;
  page?: number | undefined;
  pageSize?: number | undefined;
}

export const fetchCategories = async () =>
  (await authedFetch<{ items: CategoryView[] }>('/v1/categories')).items;

export const fetchAdminProducts = (query: AdminProductsQuery) =>
  authedFetch<Page<AdminProductView>>('/v1/admin/products', {
    query: {
      q: query.q || undefined,
      status: query.status || undefined,
      page: query.page,
      pageSize: query.pageSize,
    },
  });

export const fetchAdminProduct = (id: string) =>
  authedFetch<AdminProductView>(`/v1/admin/products/${id}`);

export interface ProductDetailsBody {
  slug: string;
  title: string;
  description: string;
  categoryId: string;
  attributes: Record<string, string>;
  status: AdminProductView['status'];
}

export const createProduct = (body: ProductDetailsBody) =>
  authedFetch<AdminProductView>('/v1/admin/products', { method: 'POST', body });

export const patchProduct = (id: string, body: Partial<ProductDetailsBody>) =>
  authedFetch<AdminProductView>(`/v1/admin/products/${id}`, { method: 'PATCH', body });

export const setProductMarket = (
  id: string,
  market: MarketCode,
  body: { active: boolean; freeDelivery: boolean; codAvailable: boolean },
) =>
  authedFetch<AdminProductView>(`/v1/admin/products/${id}/markets/${market}`, {
    method: 'PUT',
    body,
  });

export interface VariantBody {
  sku: string;
  size: string;
  colour: string;
  weightG: number;
  barcode: string | null;
  active: boolean;
}

export const createVariant = (productId: string, body: VariantBody) =>
  authedFetch<AdminProductView>(`/v1/admin/products/${productId}/variants`, {
    method: 'POST',
    body,
  });

export const patchVariant = (productId: string, variantId: string, body: Partial<VariantBody>) =>
  authedFetch<AdminProductView>(`/v1/admin/products/${productId}/variants/${variantId}`, {
    method: 'PATCH',
    body,
  });

export const deleteVariant = (productId: string, variantId: string) =>
  authedFetch<void>(`/v1/admin/products/${productId}/variants/${variantId}`, {
    method: 'DELETE',
  });

export const setVariantPrice = (
  productId: string,
  variantId: string,
  market: MarketCode,
  body: { price: number; mrp: number },
) =>
  authedFetch<AdminProductView>(
    `/v1/admin/products/${productId}/variants/${variantId}/prices/${market}`,
    { method: 'PUT', body },
  );

/** Uploads through the presigned URL the API hands out, then attaches the image to the product. */
export async function uploadProductImage(productId: string, file: File, alt: string) {
  const presign = await authedFetch<{
    key: string;
    url: string;
    method: 'PUT';
    headers: Record<string, string>;
  }>('/v1/admin/media/uploads', {
    method: 'POST',
    body: { filename: file.name, contentType: file.type, sizeBytes: file.size },
  });
  const put = await fetch(presign.url, {
    method: presign.method,
    headers: { ...presign.headers, 'Content-Type': file.type },
    body: file,
  });
  if (!put.ok) {
    throw new ApiError(put.status, {
      statusCode: put.status,
      error: 'Upload failed',
      message: 'The image could not be uploaded',
    });
  }
  return authedFetch<{ id: string }>(`/v1/admin/products/${productId}/media`, {
    method: 'POST',
    body: { key: presign.key, alt },
  });
}

export const detachProductImage = (productId: string, mediaId: string) =>
  authedFetch<void>(`/v1/admin/products/${productId}/media/${mediaId}`, { method: 'DELETE' });

export const reorderProductImages = (productId: string, ids: string[]) =>
  authedFetch<AdminProductView>(`/v1/admin/products/${productId}/media/order`, {
    method: 'PUT',
    body: { ids },
  });

export interface ImportReport {
  rows: number;
  variantsCreated: number;
  variantsUpdated: number;
  pricesSet: number;
  stockAdjusted: number;
  errors: { row: number; column: string; message: string }[];
}

export const exportProductSheet = () =>
  authedFetch<string>('/v1/admin/products/export.csv', { accept: 'text' });

export const importProductSheet = (csv: string) =>
  authedFetch<ImportReport>('/v1/admin/products/import', {
    method: 'POST',
    raw: { contentType: 'text/csv', body: csv },
  });

// Inventory (T5.3b)

export const fetchStockLevels = (query: { q?: string; low?: boolean; pageSize?: number }) =>
  authedFetch<Page<StockLevelView>>('/v1/admin/inventory/levels', {
    query: {
      q: query.q || undefined,
      low: query.low ? 'true' : undefined,
      pageSize: query.pageSize,
    },
  });

export const saveStockSettings = (
  variantId: string,
  body: { binLocation: string | null; reorderPoint: number; reorderQty: number },
) =>
  authedFetch<StockLevelView>(`/v1/admin/inventory/levels/${variantId}`, { method: 'PUT', body });

export const requestAdjustment = (body: {
  variantId: string;
  delta: number;
  reason: StockAdjustmentReason;
  note?: string;
}) => authedFetch<StockAdjustmentView>('/v1/admin/inventory/adjustments', { method: 'POST', body });

export const fetchAdjustments = async (status?: string) =>
  (
    await authedFetch<{ items: StockAdjustmentView[] }>('/v1/admin/inventory/adjustments', {
      query: { status: status || undefined },
    })
  ).items;

export const approveAdjustment = (id: string) =>
  authedFetch<StockAdjustmentView>(`/v1/admin/inventory/adjustments/${id}/approve`, {
    method: 'POST',
    body: {},
  });

export const rejectAdjustment = (id: string, note: string) =>
  authedFetch<StockAdjustmentView>(`/v1/admin/inventory/adjustments/${id}/reject`, {
    method: 'POST',
    body: { note },
  });

export const fetchStockCounts = async (status?: string) =>
  (
    await authedFetch<{ items: StockCountSummaryView[] }>('/v1/admin/inventory/counts', {
      query: { status: status || undefined },
    })
  ).items;

export const fetchStockCount = (id: string) =>
  authedFetch<StockCountView>(`/v1/admin/inventory/counts/${id}`);

export const openStockCount = (scope: StockCountScope) =>
  authedFetch<StockCountView>('/v1/admin/inventory/counts', { method: 'POST', body: { scope } });

export const saveStockCountLines = (id: string, lines: { variantId: string; counted: number }[]) =>
  authedFetch<StockCountView>(`/v1/admin/inventory/counts/${id}/lines`, {
    method: 'PUT',
    body: { lines },
  });

export const submitStockCount = (id: string, uncountedAsExpected: boolean) =>
  authedFetch<StockCountView>(`/v1/admin/inventory/counts/${id}/submit`, {
    method: 'POST',
    body: { uncountedAsExpected },
  });

export const approveStockCount = (id: string) =>
  authedFetch<StockCountView>(`/v1/admin/inventory/counts/${id}/approve`, {
    method: 'POST',
    body: {},
  });

export const cancelStockCount = (id: string) =>
  authedFetch<StockCountView>(`/v1/admin/inventory/counts/${id}/cancel`, {
    method: 'POST',
    body: {},
  });

export const fetchSuppliers = async (all = false) =>
  (
    await authedFetch<{ items: SupplierView[] }>('/v1/admin/inventory/suppliers', {
      query: { all: all ? 'true' : undefined },
    })
  ).items;

export interface SupplierBody {
  name?: string;
  contact?: SupplierContact;
  taxId?: string | null;
  active?: boolean;
}

export const createSupplier = (body: SupplierBody) =>
  authedFetch<SupplierView>('/v1/admin/inventory/suppliers', { method: 'POST', body });

export const updateSupplier = (id: string, body: SupplierBody) =>
  authedFetch<SupplierView>(`/v1/admin/inventory/suppliers/${id}`, { method: 'PATCH', body });

export interface PurchaseOrderBody {
  supplierId?: string;
  expectedAt?: string | null;
  note?: string | null;
  lines?: { variantId: string; qtyOrdered: number; unitCost: number }[];
}

export const fetchPurchaseOrders = async (status?: PurchaseOrderStatus | '') =>
  (
    await authedFetch<{ items: PurchaseOrderSummaryView[] }>(
      '/v1/admin/inventory/purchase-orders',
      {
        query: { status: status || undefined },
      },
    )
  ).items;

export const fetchPurchaseOrder = (id: string) =>
  authedFetch<PurchaseOrderView>(`/v1/admin/inventory/purchase-orders/${id}`);

export const createPurchaseOrder = (body: PurchaseOrderBody) =>
  authedFetch<PurchaseOrderView>('/v1/admin/inventory/purchase-orders', { method: 'POST', body });

export const updatePurchaseOrder = (id: string, body: PurchaseOrderBody) =>
  authedFetch<PurchaseOrderView>(`/v1/admin/inventory/purchase-orders/${id}`, {
    method: 'PATCH',
    body,
  });

export const sendPurchaseOrder = (id: string) =>
  authedFetch<PurchaseOrderView>(`/v1/admin/inventory/purchase-orders/${id}/send`, {
    method: 'POST',
    body: {},
  });

export const cancelPurchaseOrder = (id: string) =>
  authedFetch<PurchaseOrderView>(`/v1/admin/inventory/purchase-orders/${id}/cancel`, {
    method: 'POST',
    body: {},
  });

export interface ReceiptLineBody {
  poLineId?: string;
  barcode?: string;
  sku?: string;
  qty: number;
}

export const fetchReceipts = async (purchaseOrderId: string) =>
  (
    await authedFetch<{ items: GoodsReceiptView[] }>(
      `/v1/admin/inventory/purchase-orders/${purchaseOrderId}/receipts`,
    )
  ).items;

export const recordReceipt = (
  purchaseOrderId: string,
  body: { lines: ReceiptLineBody[]; note?: string },
) =>
  authedFetch<GoodsReceiptView>(`/v1/admin/inventory/purchase-orders/${purchaseOrderId}/receipts`, {
    method: 'POST',
    body,
  });

export const closePurchaseOrderShort = (id: string, note: string) =>
  authedFetch<PurchaseOrderView>(`/v1/admin/inventory/purchase-orders/${id}/close`, {
    method: 'POST',
    body: { note },
  });

export const fetchStockAlerts = async (status: 'open' | 'resolved' = 'open') =>
  (
    await authedFetch<{ items: StockAlertView[] }>('/v1/admin/inventory/alerts', {
      query: { status },
    })
  ).items;
