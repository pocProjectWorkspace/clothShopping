'use client';

import type {
  AdminRefundView,
  AdminReturnView,
  RefundReportView,
  ShipmentView,
  WarehouseQueueEntryView,
} from '@kapda/catalog';

import { authedFetch } from './auth';

export const fetchQueue = async () =>
  (await authedFetch<{ items: WarehouseQueueEntryView[] }>('/v1/admin/warehouse/queue')).items;

export const packOrder = (orderId: string) =>
  authedFetch<ShipmentView>(`/v1/admin/orders/${orderId}/pack`, { method: 'POST', body: {} });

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
