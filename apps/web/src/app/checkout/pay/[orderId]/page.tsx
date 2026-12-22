import { t } from '@kapda/catalog';
import type { Metadata } from 'next';
import { Suspense } from 'react';

import { PayView } from '@/components/checkout/PayView';

export const metadata: Metadata = { title: t('pay.title') };

type Params = Promise<{ orderId: string }>;

async function Pay({ params }: { params: Params }) {
  const { orderId } = await params;
  return <PayView orderId={orderId} />;
}

export default function PayPage({ params }: { params: Params }) {
  return (
    <main>
      <Suspense fallback={null}>
        <Pay params={params} />
      </Suspense>
    </main>
  );
}
