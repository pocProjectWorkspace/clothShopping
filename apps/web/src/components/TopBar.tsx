import { t } from '@kapda/catalog';
import Link from 'next/link';

import { BagLink } from './BagLink';
import { HeartIcon } from './icons';
import { MarketSwitch } from './MarketSwitch';
import { SearchForm } from './SearchForm';

/** Desktop header. Phones use the per-page headers and BottomNav. */
export function TopBar() {
  return (
    <header className="hidden border-b border-line bg-cream/95 backdrop-blur md:block">
      <div className="mx-auto flex max-w-5xl items-center gap-6 px-4 py-3">
        <Link href="/" className="text-xl font-extrabold text-coral">
          {t('brand.name')}
        </Link>
        <nav className="flex gap-4 text-sm font-semibold">
          <Link href="/c">{t('nav.categories')}</Link>
          <Link href="/wishlist">{t('nav.wishlist')}</Link>
          <Link href="/account">{t('nav.account')}</Link>
        </nav>
        <div className="ms-auto w-80">
          <SearchForm />
        </div>
        <MarketSwitch compact />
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
  );
}
