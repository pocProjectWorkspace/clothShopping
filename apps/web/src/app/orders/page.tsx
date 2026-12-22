import { t } from '@kapda/catalog';
import type { Metadata } from 'next';

import { OrdersListView } from '@/components/orders/OrdersListView';
import { PageHeader } from '@/components/PageHeader';

export const metadata: Metadata = { title: t('orders.title') };

export default function OrdersPage() {
  return (
    <main>
      <PageHeader title={t('orders.title')} backHref="/account" />
      <OrdersListView />
    </main>
  );
}
