'use client';

import { t } from '@kapda/catalog';
import { useParams } from 'next/navigation';

import { ProductEditor } from '@/components/ProductEditor';

export default function EditProductPage() {
  const { id } = useParams<{ id: string }>();
  return (
    <section className="max-w-4xl">
      <h1 className="text-xl font-extrabold">{t('admin.products.editTitle')}</h1>
      <ProductEditor id={id} />
    </section>
  );
}
