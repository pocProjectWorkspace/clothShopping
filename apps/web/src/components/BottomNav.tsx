'use client';

import { t } from '@kapda/catalog';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { GridIcon, HeartIcon, HomeIcon, UserIcon } from './icons';

const tabs = [
  { href: '/', label: t('nav.home'), Icon: HomeIcon },
  { href: '/c', label: t('nav.categories'), Icon: GridIcon },
  { href: '/wishlist', label: t('nav.wishlist'), Icon: HeartIcon },
  { href: '/account', label: t('nav.account'), Icon: UserIcon },
] as const;

export function BottomNav() {
  const pathname = usePathname();
  // Product, bag and checkout carry their own sticky action bar where the tabs would sit.
  if (
    pathname.startsWith('/p/') ||
    pathname === '/bag' ||
    pathname.startsWith('/checkout') ||
    /^\/orders\/[^/]+\/return$/.test(pathname)
  ) {
    return null;
  }
  return (
    <nav
      aria-label={t('nav.home')}
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white/95 backdrop-blur md:hidden"
    >
      <ul className="mx-auto grid max-w-md grid-cols-4">
        {tabs.map(({ href, label, Icon }) => {
          const active = href === '/' ? pathname === '/' : pathname.startsWith(href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? 'page' : undefined}
                className={`tap flex flex-col items-center gap-0.5 py-2 text-xs font-semibold ${
                  active ? 'text-coral' : 'text-ink'
                }`}
              >
                <Icon />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
