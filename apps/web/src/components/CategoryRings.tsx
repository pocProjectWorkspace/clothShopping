import { t } from '@kapda/catalog';
import Image from 'next/image';
import Link from 'next/link';
import { connection } from 'next/server';

import { listCategories } from '@/lib/catalogue';

/** The horizontal strip of category rings on the home page. */
export async function CategoryRings() {
  // Request time only: keeps the build from calling the API while the shell is prerendered.
  await connection();
  const categories = await listCategories();
  return (
    <section aria-label={t('nav.categories')}>
      <ul className="no-scrollbar flex gap-4 overflow-x-auto px-4">
        {categories.map((c) => (
          <li key={c.id} className="shrink-0">
            <Link href={`/c/${c.slug}`} className="flex w-16 flex-col items-center gap-1.5">
              <span className="relative block size-16 overflow-hidden rounded-full border-2 border-coral">
                <Image src={c.image} alt="" fill sizes="64px" className="object-cover" />
              </span>
              <span className="text-xs font-semibold text-ink">{c.name}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function CategoryRingsSkeleton() {
  return (
    <div className="flex gap-4 overflow-hidden px-4" aria-hidden>
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="size-16 shrink-0 animate-pulse rounded-full bg-line" />
      ))}
    </div>
  );
}
