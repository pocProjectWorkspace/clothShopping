import { t } from '@kapda/catalog';

import { EmptyState } from '@/components/EmptyState';

export default function NotFound() {
  return (
    <main>
      <EmptyState
        title={t('notFound.title')}
        hint={t('notFound.hint')}
        action={{ href: '/', label: t('notFound.home') }}
      />
    </main>
  );
}
