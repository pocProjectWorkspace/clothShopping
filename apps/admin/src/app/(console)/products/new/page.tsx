'use client';

import { t } from '@kapda/catalog';

import { ProductDetailsForm } from '@/components/ProductEditor';

export default function NewProductPage() {
  return (
    <section className="max-w-3xl">
      <h1 className="text-xl font-extrabold">{t('admin.products.createTitle')}</h1>
      <ProductDetailsForm product={null} />
    </section>
  );
}
