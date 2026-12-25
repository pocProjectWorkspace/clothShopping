'use client';

import { t } from '@kapda/catalog';
import type { PurchaseOrderView } from '@kapda/catalog';
import { use, useEffect, useState } from 'react';

import { PurchaseOrderEditor } from '@/components/PurchaseOrderEditor';
import { fetchPurchaseOrder } from '@/lib/admin-api';

export default function PurchaseOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [order, setOrder] = useState<PurchaseOrderView | null | undefined>(undefined);
  useEffect(() => {
    fetchPurchaseOrder(id)
      .then(setOrder)
      .catch(() => setOrder(null));
  }, [id]);
  if (order === undefined) return <p className="text-sm text-muted">{t('admin.table.loading')}</p>;
  if (order === null) return <p className="text-sm text-coral">{t('admin.table.error')}</p>;
  return <PurchaseOrderEditor key={order.id} order={order} />;
}
