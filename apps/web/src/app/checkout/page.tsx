import { t } from '@kapda/catalog';
import type { Metadata } from 'next';

import { CheckoutView } from '@/components/checkout/CheckoutView';

export const metadata: Metadata = { title: t('checkout.title') };

export default function CheckoutPage() {
  return (
    <main>
      <CheckoutView />
    </main>
  );
}
