import { t } from '@kapda/catalog';
import type { Metadata } from 'next';

import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';

export const metadata: Metadata = { title: t('bag.step.payment') };

export default function CheckoutPage() {
  return (
    <main>
      <PageHeader title={t('bag.step.address')} backHref="/bag" />
      <EmptyState
        title={t('bag.step.payment')}
        hint={t('checkout.comingSoon')}
        action={{ href: '/bag', label: t('nav.back') }}
      />
    </main>
  );
}
