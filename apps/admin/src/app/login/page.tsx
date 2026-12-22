import { t } from '@kapda/catalog';
import type { Metadata } from 'next';

import { StaffLogin } from '@/components/StaffLogin';

export const metadata: Metadata = { title: t('admin.signIn') };

export default function LoginPage() {
  return (
    <main className="px-4">
      <StaffLogin />
    </main>
  );
}
