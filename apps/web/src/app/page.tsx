import { t } from '@kapda/catalog';
import Link from 'next/link';
import { connection } from 'next/server';
import { Suspense } from 'react';

import { BagLink } from '@/components/BagLink';
import { CategoryRings, CategoryRingsSkeleton } from '@/components/CategoryRings';
import { DeliverTo } from '@/components/DeliverTo';
import { GridSkeleton } from '@/components/GridSkeleton';
import { HeartIcon } from '@/components/icons';
import { ProductGrid } from '@/components/ProductGrid';
import { SearchForm } from '@/components/SearchForm';
import { TrustChips } from '@/components/TrustChips';
import { getHome, listProducts } from '@/lib/catalogue';

async function Deals() {
  await connection();
  const deals = await listProducts({ sort: 'discount', pageSize: 8 });
  return <ProductGrid products={deals.items} />;
}

/** The first live hero banner from the CMS; nothing when none is scheduled. */
async function Hero() {
  await connection();
  const { banners } = await getHome();
  const [banner] = banners;
  if (!banner) return null;
  return (
    <section className="px-4">
      <div className="relative overflow-hidden rounded-card bg-gradient-to-br from-coral to-[#F2744A] p-5 text-white">
        <p className="text-xs font-semibold tracking-wider uppercase opacity-90">
          {banner.eyebrow}
        </p>
        <h2 className="mt-1 text-xl font-extrabold">{banner.title}</h2>
        <Link
          href={banner.href}
          className="tap mt-4 inline-flex items-center rounded-pill bg-white px-5 text-sm font-bold text-coral"
        >
          {banner.cta}
        </Link>
      </div>
    </section>
  );
}

/** Curated collections from the CMS, each a titled grid of product cards. */
async function Collections() {
  await connection();
  const { collections } = await getHome();
  return (
    <>
      {collections.map((c) => (
        <section key={c.id} className="px-4" data-testid="home-collection">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-lg font-extrabold">{c.title}</h2>
            {c.href && (
              <Link href={c.href} className="text-sm font-bold text-coral">
                {t('home.seeAll')}
              </Link>
            )}
          </div>
          <ProductGrid products={c.products} />
        </section>
      ))}
    </>
  );
}

export default function HomePage() {
  return (
    <main className="flex flex-col gap-5 pb-4">
      <header className="flex items-start justify-between px-4 pt-3 md:hidden">
        <div>
          <Link href="/" className="text-xl font-extrabold text-coral">
            {t('brand.name')}
          </Link>
          <DeliverTo />
        </div>
        <div className="flex gap-2">
          <Link
            href="/wishlist"
            aria-label={t('nav.wishlist')}
            className="tap inline-flex items-center justify-center rounded-full bg-white text-ink shadow-card"
          >
            <HeartIcon />
          </Link>
          <BagLink />
        </div>
      </header>

      <div className="px-4 md:hidden">
        <SearchForm />
      </div>

      <Suspense fallback={<CategoryRingsSkeleton />}>
        <CategoryRings />
      </Suspense>

      <Suspense fallback={null}>
        <Hero />
      </Suspense>

      <TrustChips />

      <section className="px-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-extrabold">{t('home.deals')}</h2>
          <Link href="/c/kurtis?sort=discount" className="text-sm font-bold text-coral">
            {t('home.seeAll')}
          </Link>
        </div>
        <Suspense fallback={<GridSkeleton count={4} />}>
          <Deals />
        </Suspense>
      </section>

      <Suspense fallback={null}>
        <Collections />
      </Suspense>
    </main>
  );
}
