import { t } from '@kapda/catalog';
import Image from 'next/image';
import Link from 'next/link';

import { BagLink } from '@/components/BagLink';
import { DeliverTo } from '@/components/DeliverTo';
import { HeartIcon } from '@/components/icons';
import { ProductGrid } from '@/components/ProductGrid';
import { SearchForm } from '@/components/SearchForm';
import { TrustChips } from '@/components/TrustChips';
import { listBanners, listCategories, listProducts } from '@/lib/catalogue';

export default function HomePage() {
  const categories = listCategories();
  const [banner] = listBanners();
  const deals = listProducts({ sort: 'discount', pageSize: 8 });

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

      {banner && (
        <section className="px-4">
          <div className="relative overflow-hidden rounded-card bg-gradient-to-br from-coral to-[#F2744A] p-5 text-white">
            <p className="text-xs font-semibold uppercase tracking-wider opacity-90">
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
      )}

      <TrustChips />

      <section className="px-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-extrabold">{t('home.deals')}</h2>
          <Link href="/c/kurtis?sort=discount" className="text-sm font-bold text-coral">
            {t('home.seeAll')}
          </Link>
        </div>
        <ProductGrid products={deals.items} />
      </section>
    </main>
  );
}
