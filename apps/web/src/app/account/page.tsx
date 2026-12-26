import { t } from '@kapda/catalog';
import type { Metadata } from 'next';

import { AccountView } from '@/components/account/AccountView';
import { MarketSwitch } from '@/components/MarketSwitch';
import { PageHeader } from '@/components/PageHeader';

export const metadata: Metadata = { title: t('account.title') };

export default function AccountPage() {
  return (
    <main>
      <PageHeader title={t('account.title')} backHref="/" />
      <AccountView />
      <MarketSwitch />
    </main>
  );
}
