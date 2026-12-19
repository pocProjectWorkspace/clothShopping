'use client';

import { productSorts, t } from '@kapda/catalog';
import type { ProductSort } from '@kapda/catalog';
import { usePathname, useRouter } from 'next/navigation';

export function SortSelect({ value }: { value: ProductSort }) {
  const router = useRouter();
  const pathname = usePathname();
  return (
    <label className="flex items-center gap-2 text-sm font-semibold text-ink">
      {t('category.sort')}
      <select
        value={value}
        onChange={(e) => {
          const sort = e.target.value;
          router.replace(sort === 'popular' ? pathname : `${pathname}?sort=${sort}`);
        }}
        className="tap rounded-pill border border-line bg-white px-3 text-sm"
      >
        {productSorts.map((s) => (
          <option key={s} value={s}>
            {t(`sort.${s}`)}
          </option>
        ))}
      </select>
    </label>
  );
}
