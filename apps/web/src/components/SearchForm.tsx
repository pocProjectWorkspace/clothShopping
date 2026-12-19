'use client';

import { t } from '@kapda/catalog';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { useSearchStore } from '@/store/search';

import { SearchIcon } from './icons';

export function SearchForm({
  initial = '',
  autoFocus = false,
  placeholder = t('home.searchPlaceholder'),
}: {
  initial?: string;
  autoFocus?: boolean;
  placeholder?: string;
}) {
  const router = useRouter();
  const remember = useSearchStore((s) => s.remember);
  const [value, setValue] = useState(initial);
  return (
    <form
      role="search"
      className="flex items-center gap-2 rounded-card border border-line bg-white px-3 shadow-card"
      onSubmit={(e) => {
        e.preventDefault();
        const q = value.trim();
        if (!q) return;
        remember(q);
        router.push(`/search?q=${encodeURIComponent(q)}`);
      }}
    >
      <SearchIcon className="shrink-0 text-muted" />
      <input
        type="search"
        name="q"
        aria-label={t('nav.search')}
        placeholder={placeholder}
        autoFocus={autoFocus}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        className="tap w-full bg-transparent text-base text-ink placeholder:text-muted focus:outline-none"
      />
    </form>
  );
}
