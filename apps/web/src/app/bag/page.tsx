import { t } from '@kapda/catalog';
import type { Metadata } from 'next';

import { BagView } from '@/components/bag/BagView';

export const metadata: Metadata = { title: t('bag.title') };

export default function BagPage() {
  return (
    <main>
      <BagView />
    </main>
  );
}
