import { t } from '@kapda/catalog';
import type { CategoryView, StockCountScope } from '@kapda/catalog';

/** Human wording for a count's scope, resolving the category name when known. */
export function describeScope(scope: StockCountScope, categories: CategoryView[]): string {
  if (scope.kind === 'bin') return `${t('admin.inventory.scope.bin')} ${scope.bin}`;
  if (scope.kind === 'category') {
    const name = categories.find((c) => c.id === scope.categoryId)?.name ?? '';
    return `${t('admin.inventory.scope.category')} ${name}`.trim();
  }
  return t('admin.inventory.scope.full');
}
