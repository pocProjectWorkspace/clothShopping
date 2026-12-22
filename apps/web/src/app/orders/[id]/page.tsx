import { t } from '@kapda/catalog';
import type { Metadata } from 'next';
import { Suspense } from 'react';

import { OrderDetailView } from '@/components/orders/OrderDetailView';

export const metadata: Metadata = { title: t('orders.title') };

type Params = Promise<{ id: string }>;

async function Detail({ params }: { params: Params }) {
  const { id } = await params;
  return <OrderDetailView orderId={id} />;
}

export default function OrderPage({ params }: { params: Params }) {
  return (
    <main>
      <Suspense fallback={null}>
        <Detail params={params} />
      </Suspense>
    </main>
  );
}
