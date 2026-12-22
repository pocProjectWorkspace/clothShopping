import { t } from '@kapda/catalog';
import type { Metadata } from 'next';
import { Suspense } from 'react';

import { OrderSuccessView } from '@/components/checkout/OrderSuccessView';

export const metadata: Metadata = { title: t('success.title') };

type Params = Promise<{ id: string }>;

async function Success({ params }: { params: Params }) {
  const { id } = await params;
  return <OrderSuccessView orderId={id} />;
}

export default function OrderSuccessPage({ params }: { params: Params }) {
  return (
    <main>
      <Suspense fallback={null}>
        <Success params={params} />
      </Suspense>
    </main>
  );
}
