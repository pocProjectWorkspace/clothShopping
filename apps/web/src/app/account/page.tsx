import { t } from '@kapda/catalog';
import type { Metadata } from 'next';

import { EmptyState } from '@/components/EmptyState';
import { UserIcon } from '@/components/icons';
import { PageHeader } from '@/components/PageHeader';
import { market } from '@/lib/market';

export const metadata: Metadata = { title: t('account.title') };

export default function AccountPage() {
  return (
    <main>
      <PageHeader title={t('account.title')} backHref="/" />
      <EmptyState
        icon={<UserIcon size={40} />}
        title={market.name}
        hint={t('account.comingSoon')}
      />
    </main>
  );
}
