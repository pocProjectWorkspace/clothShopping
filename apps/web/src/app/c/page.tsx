import { t } from '@kapda/catalog';
import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { connection } from 'next/server';
import { Suspense } from 'react';

import { PageHeader } from '@/components/PageHeader';
import { listCategories } from '@/lib/catalogue';

export const metadata: Metadata = { title: t('nav.categories') };

async function CategoryList() {
  await connection();
  const categories = await listCategories();
  return (
    <ul className="grid grid-cols-2 gap-3 px-4 pt-2 md:grid-cols-4">
      {categories.map((c) => (
        <li key={c.id}>
          <Link
            href={`/c/${c.slug}`}
            className="flex items-center gap-3 rounded-card border border-line bg-white p-3 font-bold text-ink"
          >
            <span className="relative block size-12 shrink-0 overflow-hidden rounded-full">
              <Image src={c.image} alt="" fill sizes="48px" className="object-cover" />
            </span>
            {c.name}
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function CategoriesPage() {
  return (
    <main>
      <PageHeader title={t('nav.categories')} backHref="/" />
      <Suspense
        fallback={
          <div className="grid grid-cols-2 gap-3 px-4 pt-2 md:grid-cols-4" aria-hidden>
            {Array.from({ length: 8 }, (_, i) => (
              <div key={i} className="h-[72px] animate-pulse rounded-card bg-line" />
            ))}
          </div>
        }
      >
        <CategoryList />
      </Suspense>
    </main>
  );
}
