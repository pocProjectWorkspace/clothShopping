import { t } from '@kapda/catalog';
import type { Metadata } from 'next';
import { Suspense } from 'react';

import { ReturnRequestView } from '@/components/orders/ReturnRequestView';

export const metadata: Metadata = { title: t('return.title') };

type Params = Promise<{ id: string }>;

async function Return({ params }: { params: Params }) {
  const { id } = await params;
  return <ReturnRequestView orderId={id} />;
}

export default function ReturnPage({ params }: { params: Params }) {
  return (
    <main>
      <Suspense fallback={null}>
        <Return params={params} />
      </Suspense>
    </main>
  );
}
