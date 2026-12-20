import { t } from '@kapda/catalog';
import type { Metadata } from 'next';

import { LoginForm } from '@/components/auth/LoginForm';
import { PageHeader } from '@/components/PageHeader';

export const metadata: Metadata = { title: t('login.title') };

export default function LoginPage() {
  return (
    <main className="mx-auto max-w-md">
      <PageHeader title={t('login.title')} backHref="/account" />
      <LoginForm />
    </main>
  );
}
