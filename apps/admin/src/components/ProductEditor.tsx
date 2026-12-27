'use client';

import { formatMoney, marketCodes, markets, t } from '@kapda/catalog';
import type {
  AdminProductView,
  AdminVariantView,
  CategoryView,
  MarketCode,
  MarketSettingsView,
} from '@kapda/catalog';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';

import {
  createProduct,
  createVariant,
  deleteVariant,
  detachProductImage,
  fetchAdminProduct,
  fetchCategories,
  patchProduct,
  patchVariant,
  reorderProductImages,
  setProductMarket,
  setVariantPrice,
  uploadProductImage,
  fetchMarketSettings,
} from '@/lib/admin-api';
import type { ProductDetailsBody, VariantBody } from '@/lib/admin-api';
import { ApiError } from '@/lib/api';

const WEB_URL = (process.env['NEXT_PUBLIC_WEB_URL'] ?? 'http://localhost:3000').replace(/\/$/, '');

const input = 'rounded-card border border-line bg-white px-3 py-2 text-base';
const primary =
  'tap inline-flex items-center justify-center rounded-pill bg-coral px-5 text-sm font-bold text-white disabled:opacity-50';
const secondary =
  'tap inline-flex items-center justify-center rounded-pill border-2 border-ink px-4 text-sm font-bold disabled:opacity-50';

type Notice = { kind: 'ok' | 'error'; text: string } | null;

function reasonOf(err: unknown): string {
  if (!(err instanceof ApiError)) return '';
  const issues = (err.body as { issues?: { path?: string; message: string }[] }).issues;
  if (issues?.length)
    return issues.map((i) => (i.path ? `${i.path}: ${i.message}` : i.message)).join(' ');
  return err.body.message;
}

function NoticeLine({ notice }: { notice: Notice }) {
  if (!notice) return null;
  return (
    <p
      role="status"
      className={`mt-3 rounded-card px-4 py-3 text-sm font-semibold ${
        notice.kind === 'ok' ? 'bg-success/10 text-success' : 'bg-coral-soft text-coral'
      }`}
    >
      {notice.text}
    </p>
  );
}

function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="flex flex-col gap-1 text-sm font-semibold">
      {label}
      {children}
      {hint && <span className="text-xs font-normal text-muted">{hint}</span>}
    </label>
  );
}

/** Title, slug, description, category, attributes and status. Creates when `product` is null. */
export function ProductDetailsForm({
  product,
  onSaved,
}: {
  product: AdminProductView | null;
  onSaved?: (product: AdminProductView) => void;
}) {
  const router = useRouter();
  const [categories, setCategories] = useState<CategoryView[]>([]);
  const [form, setForm] = useState<ProductDetailsBody>({
    slug: product?.slug ?? '',
    title: product?.title ?? '',
    description: product?.description ?? '',
    categoryId: product?.categoryId ?? '',
    attributes: product?.attributes ?? {},
    status: product?.status ?? 'draft',
  });
  const [attributes, setAttributes] = useState<{ name: string; value: string }[]>(
    Object.entries(product?.attributes ?? {}).map(([name, value]) => ({ name, value })),
  );
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetchCategories()
      .then((items) => {
        setCategories(items);
        setForm((f) => (f.categoryId ? f : { ...f, categoryId: items[0]?.id ?? '' }));
      })
      .catch(() => setNotice({ kind: 'error', text: t('admin.table.error') }));
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    const body: ProductDetailsBody = {
      ...form,
      attributes: Object.fromEntries(
        attributes.filter((a) => a.name.trim()).map((a) => [a.name.trim(), a.value.trim()]),
      ),
    };
    try {
      if (product) {
        const saved = await patchProduct(product.id, body);
        setNotice({ kind: 'ok', text: t('admin.products.saved') });
        onSaved?.(saved);
      } else {
        const created = await createProduct(body);
        router.replace(`/products/${created.id}`);
      }
    } catch (err) {
      setNotice({ kind: 'error', text: t('admin.products.failed', { reason: reasonOf(err) }) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={(e) => void submit(e)}
      className="mt-4 grid gap-4"
      aria-label={t('admin.products.details')}
    >
      <Field label={t('admin.products.titleField')}>
        <input
          required
          minLength={2}
          maxLength={140}
          value={form.title}
          onChange={(e) => setForm({ ...form, title: e.target.value })}
          className={input}
        />
      </Field>
      <Field label={t('admin.products.slug')} hint={t('admin.products.slugHint')}>
        <input
          required
          pattern="[a-z0-9]+(-[a-z0-9]+)*"
          minLength={2}
          maxLength={80}
          value={form.slug}
          onChange={(e) => setForm({ ...form, slug: e.target.value })}
          className={input}
        />
      </Field>
      <Field label={t('admin.products.category')}>
        <select
          required
          value={form.categoryId}
          onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
          className={input}
        >
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label={t('admin.products.description')}>
        <textarea
          rows={5}
          maxLength={5000}
          value={form.description}
          onChange={(e) => setForm({ ...form, description: e.target.value })}
          className={input}
        />
      </Field>
      <Field label={t('admin.products.status')}>
        <select
          value={form.status}
          onChange={(e) =>
            setForm({ ...form, status: e.target.value as ProductDetailsBody['status'] })
          }
          className={input}
        >
          {(['draft', 'live', 'archived'] as const).map((s) => (
            <option key={s} value={s}>
              {t(`admin.products.status.${s}`)}
            </option>
          ))}
        </select>
      </Field>
      <fieldset className="min-w-0 rounded-card border border-line p-3">
        <legend className="px-1 text-sm font-semibold">{t('admin.products.attributes')}</legend>
        {attributes.map((a, i) => (
          <div key={i} className="mb-2 flex gap-2">
            <input
              aria-label={t('admin.products.attributeName')}
              placeholder={t('admin.products.attributeName')}
              value={a.name}
              maxLength={40}
              onChange={(e) =>
                setAttributes(
                  attributes.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)),
                )
              }
              className={`${input} w-40`}
            />
            <input
              aria-label={t('admin.products.attributeValue')}
              placeholder={t('admin.products.attributeValue')}
              value={a.value}
              maxLength={120}
              onChange={(e) =>
                setAttributes(
                  attributes.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)),
                )
              }
              className={`${input} flex-1`}
            />
            <button
              type="button"
              onClick={() => setAttributes(attributes.filter((_, j) => j !== i))}
              className={secondary}
            >
              {t('admin.products.remove')}
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() => setAttributes([...attributes, { name: '', value: '' }])}
          className={secondary}
        >
          {t('admin.products.addAttribute')}
        </button>
      </fieldset>
      <div>
        <button type="submit" disabled={busy || !form.categoryId} className={primary}>
          {product ? t('admin.products.save') : t('admin.products.create')}
        </button>
      </div>
      <NoticeLine notice={notice} />
    </form>
  );
}

function MarketsPanel({
  product,
  onSaved,
}: {
  product: AdminProductView;
  onSaved: (p: AdminProductView) => void;
}) {
  const [notice, setNotice] = useState<Notice>(null);
  const [drafts, setDrafts] = useState(
    () =>
      Object.fromEntries(
        marketCodes.map((m) => [
          m,
          {
            active: product.markets[m]?.active ?? false,
            freeDelivery: product.markets[m]?.freeDelivery ?? false,
            codAvailable: product.markets[m]?.codAvailable ?? true,
          },
        ]),
      ) as Record<MarketCode, { active: boolean; freeDelivery: boolean; codAvailable: boolean }>,
  );
  const save = async (market: MarketCode) => {
    setNotice(null);
    try {
      onSaved(await setProductMarket(product.id, market, drafts[market]));
      setNotice({ kind: 'ok', text: t('admin.products.saved') });
    } catch (err) {
      setNotice({ kind: 'error', text: t('admin.products.failed', { reason: reasonOf(err) }) });
    }
  };
  return (
    <section className="mt-8" aria-label={t('admin.products.markets')}>
      <h2 className="text-base font-bold">{t('admin.products.markets')}</h2>
      <p className="mt-1 text-sm text-muted">{t('admin.products.marketsHint')}</p>
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        {marketCodes.map((market) => (
          <fieldset
            key={market}
            className="min-w-0 rounded-card border border-line bg-white p-4"
            data-testid={`market-${market}`}
          >
            <legend className="px-1 text-sm font-bold">
              {markets[market].name} ({market})
            </legend>
            {(
              [
                ['active', t('admin.products.active')],
                ['freeDelivery', t('admin.products.freeDelivery')],
                ['codAvailable', t('admin.products.codAvailable')],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="mt-2 flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={drafts[market][key]}
                  onChange={(e) =>
                    setDrafts({
                      ...drafts,
                      [market]: { ...drafts[market], [key]: e.target.checked },
                    })
                  }
                  className="size-4 accent-coral"
                />
                {label}
              </label>
            ))}
            <button type="button" onClick={() => void save(market)} className={`${secondary} mt-3`}>
              {t('admin.products.saveMarket', { market })}
            </button>
          </fieldset>
        ))}
      </div>
      <NoticeLine notice={notice} />
    </section>
  );
}

const emptyVariant: VariantBody = {
  sku: '',
  size: '',
  colour: '',
  weightG: 0,
  barcode: null,
  active: true,
};

function VariantRow({
  product,
  variant,
  onSaved,
  onError,
  locked,
}: {
  product: AdminProductView;
  variant: AdminVariantView;
  onSaved: (p: AdminProductView) => void;
  onError: (reason: string) => void;
  locked: boolean;
}) {
  const [draft, setDraft] = useState<VariantBody>({
    sku: variant.sku,
    size: variant.size,
    colour: variant.colour,
    weightG: variant.weightG,
    barcode: variant.barcode,
    active: variant.active,
  });
  const [prices, setPrices] = useState(
    () =>
      Object.fromEntries(
        marketCodes.map((m) => [
          m,
          {
            price: variant.prices[m] ? String(variant.prices[m].price) : '',
            mrp: variant.prices[m] ? String(variant.prices[m].mrp) : '',
          },
        ]),
      ) as Record<MarketCode, { price: string; mrp: string }>,
  );
  const run = async (fn: () => Promise<AdminProductView | void>) => {
    try {
      const next = await fn();
      if (next) onSaved(next);
    } catch (err) {
      onError(reasonOf(err));
    }
  };
  return (
    <div className="rounded-card border border-line bg-white p-4" data-testid="variant-row">
      <fieldset disabled={locked} className="grid gap-2 md:grid-cols-6">
        <Field label={t('admin.products.sku')}>
          <input
            value={draft.sku}
            onChange={(e) => setDraft({ ...draft, sku: e.target.value })}
            className={input}
          />
        </Field>
        <Field label={t('admin.products.size')}>
          <input
            value={draft.size}
            onChange={(e) => setDraft({ ...draft, size: e.target.value })}
            className={input}
          />
        </Field>
        <Field label={t('admin.products.colour')}>
          <input
            value={draft.colour}
            onChange={(e) => setDraft({ ...draft, colour: e.target.value })}
            className={input}
          />
        </Field>
        <Field label={t('admin.products.weight')}>
          <input
            type="number"
            min={0}
            value={draft.weightG}
            onChange={(e) => setDraft({ ...draft, weightG: Number(e.target.value) })}
            className={input}
          />
        </Field>
        <Field label={t('admin.products.barcode')}>
          <input
            value={draft.barcode ?? ''}
            onChange={(e) => setDraft({ ...draft, barcode: e.target.value.trim() || null })}
            className={input}
          />
        </Field>
        <label className="flex items-center gap-2 self-end pb-2 text-sm font-semibold">
          <input
            type="checkbox"
            checked={draft.active}
            onChange={(e) => setDraft({ ...draft, active: e.target.checked })}
            className="size-4 accent-coral"
          />
          {t('admin.products.variantActive')}
        </label>
      </fieldset>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        {marketCodes.map((market) => (
          <div key={market} className="flex items-end gap-2 rounded-card bg-cream p-2">
            <Field label={t('admin.products.priceIn', { market })}>
              <input
                type="number"
                min={0}
                step={1}
                value={prices[market].price}
                onChange={(e) =>
                  setPrices({ ...prices, [market]: { ...prices[market], price: e.target.value } })
                }
                className={`${input} w-32`}
              />
            </Field>
            <Field label={t('admin.products.mrpIn', { market })}>
              <input
                type="number"
                min={0}
                step={1}
                value={prices[market].mrp}
                onChange={(e) =>
                  setPrices({ ...prices, [market]: { ...prices[market], mrp: e.target.value } })
                }
                className={`${input} w-32`}
              />
            </Field>
            <button
              type="button"
              disabled={prices[market].price === '' || prices[market].mrp === ''}
              onClick={() =>
                void run(() =>
                  setVariantPrice(product.id, variant.id, market, {
                    price: Number(prices[market].price),
                    mrp: Number(prices[market].mrp),
                  }),
                )
              }
              className={secondary}
              aria-label={`${t('admin.products.savePrice')} ${market} ${variant.sku}`}
            >
              {t('admin.products.savePrice')}
            </button>
            {variant.prices[market] && (
              <span className="pb-2 text-xs text-muted">
                {formatMoney(variant.prices[market].price, markets[market].currency)}
              </span>
            )}
          </div>
        ))}
      </div>
      <div className="mt-3 flex gap-2" hidden={locked}>
        <button
          type="button"
          onClick={() => void run(() => patchVariant(product.id, variant.id, draft))}
          className={primary}
          aria-label={`${t('admin.products.save')} ${variant.sku}`}
        >
          {t('admin.products.save')}
        </button>
        <button
          type="button"
          onClick={() =>
            void run(() =>
              deleteVariant(product.id, variant.id).then(() => fetchAdminProduct(product.id)),
            )
          }
          className={secondary}
          aria-label={`${t('admin.products.deleteVariant')} ${variant.sku}`}
        >
          {t('admin.products.deleteVariant')}
        </button>
      </div>
    </div>
  );
}

function VariantsPanel({
  product,
  onSaved,
  locked,
}: {
  product: AdminProductView;
  onSaved: (p: AdminProductView) => void;
  /** Variants arrive from the source market: prices stay editable, the rest is read-only. */
  locked: boolean;
}) {
  const [notice, setNotice] = useState<Notice>(null);
  const [draft, setDraft] = useState<VariantBody>(emptyVariant);
  const add = async (e: FormEvent) => {
    e.preventDefault();
    setNotice(null);
    try {
      onSaved(await createVariant(product.id, draft));
      setDraft(emptyVariant);
    } catch (err) {
      setNotice({ kind: 'error', text: t('admin.products.failed', { reason: reasonOf(err) }) });
    }
  };
  return (
    <section className="mt-8" aria-label={t('admin.products.variants')}>
      <h2 className="text-base font-bold">{t('admin.products.variants')}</h2>
      <p className="mt-1 text-sm text-muted">{t('admin.products.variantsHint')}</p>
      <div className="mt-3 grid gap-3">
        {product.variants.map((v) => (
          <VariantRow
            key={`${v.id}-${product.updatedAt}`}
            product={product}
            variant={v}
            locked={locked}
            onSaved={(p) => {
              onSaved(p);
              setNotice({ kind: 'ok', text: t('admin.products.saved') });
            }}
            onError={(reason) =>
              setNotice({ kind: 'error', text: t('admin.products.failed', { reason }) })
            }
          />
        ))}
      </div>
      <form
        onSubmit={(e) => void add(e)}
        className="mt-4 rounded-card border border-dashed border-line p-4"
        aria-label={t('admin.products.addVariant')}
        hidden={locked}
      >
        <div className="grid gap-2 md:grid-cols-5">
          <Field label={t('admin.products.sku')}>
            <input
              required
              value={draft.sku}
              onChange={(e) => setDraft({ ...draft, sku: e.target.value })}
              className={input}
            />
          </Field>
          <Field label={t('admin.products.size')}>
            <input
              required
              value={draft.size}
              onChange={(e) => setDraft({ ...draft, size: e.target.value })}
              className={input}
            />
          </Field>
          <Field label={t('admin.products.colour')}>
            <input
              required
              value={draft.colour}
              onChange={(e) => setDraft({ ...draft, colour: e.target.value })}
              className={input}
            />
          </Field>
          <Field label={t('admin.products.weight')}>
            <input
              type="number"
              min={0}
              value={draft.weightG}
              onChange={(e) => setDraft({ ...draft, weightG: Number(e.target.value) })}
              className={input}
            />
          </Field>
          <div className="self-end">
            <button type="submit" className={primary}>
              {t('admin.products.addVariant')}
            </button>
          </div>
        </div>
      </form>
      <NoticeLine notice={notice} />
    </section>
  );
}

function ImagesPanel({
  product,
  onSaved,
}: {
  product: AdminProductView;
  onSaved: (p: AdminProductView) => void;
}) {
  const [notice, setNotice] = useState<Notice>(null);
  const [alt, setAlt] = useState('');
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState<string | null>(null);

  const refresh = async () => onSaved(await fetchAdminProduct(product.id));
  const fail = (err: unknown) =>
    setNotice({ kind: 'error', text: t('admin.products.failed', { reason: reasonOf(err) }) });

  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true);
    setNotice(null);
    try {
      for (const file of Array.from(files)) {
        await uploadProductImage(product.id, file, alt.trim() || product.title);
      }
      await refresh();
      setNotice({ kind: 'ok', text: t('admin.products.saved') });
    } catch (err) {
      fail(err);
    } finally {
      setUploading(false);
    }
  };

  const move = async (from: number, to: number) => {
    if (to < 0 || to >= product.media.length || from === to) return;
    const ids = product.media.map((m) => m.id);
    const [id] = ids.splice(from, 1);
    ids.splice(to, 0, id!);
    try {
      onSaved(await reorderProductImages(product.id, ids));
    } catch (err) {
      fail(err);
    }
  };

  return (
    <section className="mt-8" aria-label={t('admin.products.images')}>
      <h2 className="text-base font-bold">{t('admin.products.images')}</h2>
      <p className="mt-1 text-sm text-muted">{t('admin.products.imagesHint')}</p>
      <ul className="mt-3 flex flex-wrap gap-3" aria-label={t('admin.products.images')}>
        {product.media.map((m, i) => (
          <li
            key={m.id}
            draggable
            onDragStart={() => setDragging(m.id)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => {
              const from = product.media.findIndex((x) => x.id === dragging);
              setDragging(null);
              if (from >= 0) void move(from, i);
            }}
            className={`w-40 rounded-card border bg-white p-2 ${dragging === m.id ? 'border-coral' : 'border-line'}`}
            data-testid="product-image"
          >
            <img
              src={m.src}
              alt={m.alt}
              className="aspect-[4/5] w-full rounded-card object-cover"
            />
            <p className="mt-1 truncate text-xs text-muted" title={m.alt}>
              {i + 1}. {m.alt}
            </p>
            <div className="mt-1 flex gap-1">
              <button
                type="button"
                onClick={() => void move(i, i - 1)}
                disabled={i === 0}
                className={`${secondary} px-2`}
                aria-label={`${t('admin.products.moveEarlier')} ${i + 1}`}
              >
                ←
              </button>
              <button
                type="button"
                onClick={() => void move(i, i + 1)}
                disabled={i === product.media.length - 1}
                className={`${secondary} px-2`}
                aria-label={`${t('admin.products.moveLater')} ${i + 1}`}
              >
                →
              </button>
              <button
                type="button"
                onClick={() => void detachProductImage(product.id, m.id).then(refresh).catch(fail)}
                className={`${secondary} ml-auto px-2`}
                aria-label={`${t('admin.products.removeImage')} ${i + 1}`}
              >
                ×
              </button>
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <Field label={t('admin.products.altText')}>
          <input
            value={alt}
            maxLength={200}
            onChange={(e) => setAlt(e.target.value)}
            className={`${input} w-72`}
          />
        </Field>
        <label className={`${secondary} cursor-pointer`}>
          {uploading ? t('admin.products.uploading') : t('admin.products.upload')}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            disabled={uploading}
            onChange={(e) => void upload(e.target.files)}
            className="sr-only"
            aria-label={t('admin.products.upload')}
          />
        </label>
      </div>
      <NoticeLine notice={notice} />
    </section>
  );
}

/** The whole edit screen: details, markets, variants with prices, and images. */
/** `target`: this stack receives the catalogue from the source market (T6.4b). */
export function useCatalogueSyncRole(): MarketSettingsView['catalogueSync'] {
  const [role, setRole] = useState<MarketSettingsView['catalogueSync']>('off');
  useEffect(() => {
    fetchMarketSettings()
      .then((s) => setRole(s.catalogueSync))
      .catch(() => setRole('off'));
  }, []);
  return role;
}

export function ManagedElsewhereNotice() {
  return (
    <p role="status" className="mt-4 rounded-card bg-cream p-3 text-sm">
      {t('admin.products.managedElsewhere')}
    </p>
  );
}

export function ProductEditor({ id }: { id: string }) {
  const locked = useCatalogueSyncRole() === 'target';
  const [product, setProduct] = useState<AdminProductView | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading');
  const load = useCallback(() => {
    fetchAdminProduct(id)
      .then((p) => {
        setProduct(p);
        setState('ready');
      })
      .catch((err) =>
        setState(err instanceof ApiError && err.status === 404 ? 'missing' : 'error'),
      );
  }, [id]);
  useEffect(load, [load]);

  if (state === 'loading')
    return <p className="mt-4 text-sm text-muted">{t('admin.table.loading')}</p>;
  if (state === 'missing')
    return <p className="mt-4 text-sm font-semibold">{t('admin.products.notFound')}</p>;
  if (state === 'error' || !product) {
    return (
      <div role="alert" className="mt-4 text-sm">
        <p className="font-semibold">{t('admin.table.error')}</p>
        <button type="button" onClick={load} className={`${secondary} mt-2`}>
          {t('admin.table.retry')}
        </button>
      </div>
    );
  }
  return (
    <>
      <p className="mt-1 text-sm text-muted">
        {t(`admin.products.status.${product.status}`)} · /{product.slug}{' '}
        {product.status === 'live' && (
          <a
            href={`${WEB_URL}/p/${product.slug}`}
            target="_blank"
            rel="noreferrer"
            className="underline"
          >
            {t('admin.products.viewInStore')}
          </a>
        )}
      </p>
      {locked && <ManagedElsewhereNotice />}
      {/* Not keyed on updatedAt: a remount after saving would lose the form's own confirmation. */}
      {!locked && <ProductDetailsForm product={product} onSaved={setProduct} />}
      <MarketsPanel key={`m-${product.updatedAt}`} product={product} onSaved={setProduct} />
      <VariantsPanel product={product} onSaved={setProduct} locked={locked} />
      {!locked && <ImagesPanel product={product} onSaved={setProduct} />}
    </>
  );
}
