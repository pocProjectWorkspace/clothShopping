import { t } from '@kapda/catalog';
import type { Metadata } from 'next';

import { PageHeader } from '@/components/PageHeader';
import { WishlistGrid } from '@/components/WishlistGrid';

export const metadata: Metadata = { title: t('wishlist.title') };

export default function WishlistPage() {
  return (
    <main>
      <PageHeader title={t('wishlist.title')} backHref="/" />
      <WishlistGrid />
    </main>
  );
}
