'use client';

import { t } from '@kapda/catalog';
import type { MessageKey } from '@kapda/catalog';
import { notFound, usePathname } from 'next/navigation';

import { sectionForPath } from '@/lib/nav';

/** Every section the sidebar links to exists; the screens themselves land in T5.2 to T5.10. */
export default function SectionPage() {
  const section = sectionForPath(usePathname());
  if (!section || section.key === 'dashboard') notFound();
  const title = t(`admin.nav.${section.key}` as MessageKey);
  return (
    <section>
      <h1 className="text-xl font-extrabold">{title}</h1>
      <p className="mt-2 text-sm text-muted">{t('admin.comingSoon', { section: title })}</p>
    </section>
  );
}
