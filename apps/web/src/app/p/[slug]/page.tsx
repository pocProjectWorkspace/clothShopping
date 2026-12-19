import { discountPercent, formatMoney, fromPrice, t } from '@kapda/catalog';
import type { Metadata } from 'next';
import Image from 'next/image';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';

import { BagLink } from '@/components/BagLink';
import { PageHeader } from '@/components/PageHeader';
import { Price } from '@/components/Price';
import { ProductActions } from '@/components/product/ProductActions';
import { SizeChart } from '@/components/product/SizeChart';
import { CashIcon, ReturnIcon, StarIcon, TagIcon, TruckIcon } from '@/components/icons';
import { WishlistButton } from '@/components/WishlistButton';
import { defaultCoupon, getCategory, getProduct, listProducts } from '@/lib/catalogue';
import { market, marketCode } from '@/lib/market';

type Params = Promise<{ slug: string }>;

export function generateStaticParams() {
  return listProducts({ pageSize: 100 }).items.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const product = getProduct((await params).slug);
  return { title: product?.title ?? t('product.notFound'), description: product?.description };
}

async function ProductView({ params }: { params: Params }) {
  const { slug } = await params;
  const product = getProduct(slug);
  if (!product) notFound();
  const price = fromPrice(product, marketCode);
  const image = product.media[0];
  if (!price || !image) notFound();
  const category = getCategory(product.categorySlug);
  const coupon = defaultCoupon();
  const flags = product.markets[marketCode];
  const variants = product.variants.map((v) => ({
    id: v.id,
    size: v.size,
    amount: v.prices[marketCode].amount,
    mrp: v.prices[marketCode].mrp,
    discountPercent: discountPercent(v.prices[marketCode].amount, v.prices[marketCode].mrp),
  }));

  return (
    <article className="pb-28 md:grid md:grid-cols-2 md:gap-8 md:px-4 md:pb-8">
      <div className="relative">
        <div className="absolute inset-x-0 top-0 z-10 md:hidden">
          <PageHeader
            title=""
            trailing={
              <div className="flex gap-2">
                <WishlistButton productId={product.id} title={product.title} />
                <BagLink />
              </div>
            }
          />
        </div>
        <div className="relative aspect-[4/5] overflow-hidden bg-coral-soft md:rounded-card">
          <Image
            src={image.src}
            alt={image.alt}
            fill
            priority
            sizes="(min-width: 768px) 50vw, 100vw"
            className="object-cover"
          />
        </div>
      </div>

      <div className="flex flex-col gap-4 px-4 pt-4">
        <div>
          <h1 className="text-lg font-bold leading-snug text-ink">{product.title}</h1>
          <p className="mt-2 flex items-center gap-2 text-sm text-muted">
            <span className="inline-flex items-center gap-1 rounded-md bg-success px-1.5 py-0.5 text-xs font-bold text-white">
              {product.rating.toFixed(1)}
              <StarIcon size={11} />
            </span>
            {t('product.ratings', { count: product.ratingCount.toLocaleString('en') })}
            {category && (
              <>
                <span aria-hidden>·</span>
                <span>{category.name}</span>
              </>
            )}
          </p>
        </div>

        <Price {...price} size="lg" />

        {coupon && (
          <p className="flex items-start gap-2 rounded-card border border-coral/30 bg-coral-soft p-3 text-sm font-semibold text-coral">
            <TagIcon size={18} className="mt-0.5 shrink-0" />
            <span>
              {t('product.couponHint', {
                code: coupon.code,
                amount: formatMoney(coupon.value, market.currency),
                minOrder: formatMoney(coupon.minOrder, market.currency),
              })}
              {flags.freeDelivery && <> · {t('product.freeDelivery')}</>}
            </span>
          </p>
        )}

        <ProductActions
          productSlug={product.slug}
          title={product.title}
          variants={variants}
          trueToSizePct={product.trueToSizePct}
          sizeChart={category?.sizeChart ? <SizeChart chart={category.sizeChart} /> : null}
        />

        <ul className="flex flex-col gap-2 rounded-card border border-line bg-white p-3 text-sm font-medium text-ink">
          <li className="flex items-center gap-2">
            <TruckIcon size={18} className="text-success" />
            {t('product.deliveryIn', {
              min: market.deliveryDays.min,
              max: market.deliveryDays.max,
            })}
          </li>
          {flags.codAvailable && market.codAvailable && (
            <li className="flex items-center gap-2">
              <CashIcon size={18} className="text-success" />
              {t('product.codAvailable')}
            </li>
          )}
          <li className="flex items-center gap-2">
            <ReturnIcon size={18} className="text-success" />
            {t('product.returns', { days: market.returnWindowDays })}
          </li>
        </ul>

        <section>
          <h2 className="mb-2 text-base font-bold">{t('product.details')}</h2>
          <p className="text-sm text-muted">{product.description}</p>
          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
            {Object.entries(product.attributes).map(([k, v]) => (
              <div key={k} className="flex flex-col">
                <dt className="text-xs uppercase tracking-wide text-muted">{k}</dt>
                <dd className="font-semibold text-ink">{v}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </article>
  );
}

export default function ProductPage({ params }: { params: Params }) {
  return (
    <main>
      <Suspense fallback={<div className="aspect-[4/5] animate-pulse bg-line" aria-hidden />}>
        <ProductView params={params} />
      </Suspense>
    </main>
  );
}
