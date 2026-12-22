import { t } from '@kapda/catalog';
import type { Metadata } from 'next';
import { Suspense } from 'react';

import { LoginForm } from '@/components/auth/LoginForm';
import { PageHeader } from '@/components/PageHeader';
import { safeNextPath } from '@/lib/checkout.logic';

export const metadata: Metadata = { title: t('login.title') };

type SearchParams = Promise<{ next?: string | string[] }>;

/** Reads `?next=` so checkout can send a guest here and get them back afterwards. */
async function Form({ searchParams }: { searchParams: SearchParams }) {
  const { next } = await searchParams;
  return <LoginForm next={safeNextPath(Array.isArray(next) ? next[0] : next)} />;
}

export default function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <main className="mx-auto max-w-md">
      <PageHeader title={t('login.title')} backHref="/account" />
      <Suspense fallback={null}>
        <Form searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
