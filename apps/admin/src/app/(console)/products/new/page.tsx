'use client';

import { t } from '@kapda/catalog';

import {
  ManagedElsewhereNotice,
  ProductDetailsForm,
  useCatalogueSyncRole,
} from '@/components/ProductEditor';

export default function NewProductPage() {
  const locked = useCatalogueSyncRole() === 'target';
  return (
    <section className="max-w-3xl">
      <h1 className="text-xl font-extrabold">{t('admin.products.createTitle')}</h1>
      {locked ? <ManagedElsewhereNotice /> : <ProductDetailsForm product={null} />}
    </section>
  );
}
