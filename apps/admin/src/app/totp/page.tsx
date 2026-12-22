import { t } from '@kapda/catalog';
import type { Metadata } from 'next';

import { TotpSetup } from '@/components/TotpSetup';

export const metadata: Metadata = { title: t('admin.totp.title') };

export default function TotpPage() {
  return (
    <main className="px-4">
      <TotpSetup />
    </main>
  );
}
