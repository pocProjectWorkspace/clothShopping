'use client';

import { t } from '@kapda/catalog';
import type {
  AdminProductView,
  CmsBlockView,
  CmsPlacement,
  CollectionPayload,
  HeroPayload,
} from '@kapda/catalog';
import { useEffect, useState } from 'react';

import { formatDateTime } from '@/components/DataTable';
import {
  createCmsBlock,
  deleteCmsBlock,
  fetchAdminProducts,
  fetchCmsBlocks,
  reorderCmsBlocks,
  updateCmsBlock,
} from '@/lib/admin-api';
import { ApiError } from '@/lib/api';

const input = 'rounded-card border border-line bg-white px-3 py-2 text-sm';
const button =
  'tap inline-flex items-center justify-center rounded-pill px-4 text-sm font-bold disabled:opacity-50';
const small = 'tap rounded-pill border border-line px-3 py-1 text-xs font-bold disabled:opacity-40';

type Draft = {
  id?: string;
  placement: CmsPlacement;
  eyebrow: string;
  title: string;
  cta: string;
  href: string;
  products: { id: string; title: string }[];
  startsAt: string;
  endsAt: string;
};

const empty = (placement: CmsPlacement): Draft => ({
  placement,
  eyebrow: '',
  title: '',
  cta: '',
  href: '',
  products: [],
  startsAt: '',
  endsAt: '',
});

/** `datetime-local` wants local time without a zone; the API speaks ISO with an offset. */
const toLocal = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const toIso = (local: string) => (local ? new Date(local).toISOString() : null);

/**
 * Home page content (ADM-1): hero banners and curated collections per market, each with a
 * schedule and an order. The shopper home shows whatever is live right now.
 */
export default function CmsPage() {
  const [blocks, setBlocks] = useState<CmsBlockView[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [search, setSearch] = useState('');
  const [found, setFound] = useState<AdminProductView[]>([]);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = () =>
    fetchCmsBlocks()
      .then((b) => {
        setBlocks(b);
        setState('ready');
      })
      .catch(() => setState('error'));
  useEffect(() => {
    void load();
  }, []);

  const edit = (b: CmsBlockView) => {
    const base = {
      ...empty(b.placement),
      id: b.id,
      startsAt: toLocal(b.startsAt),
      endsAt: toLocal(b.endsAt),
    };
    if (b.placement === 'hero') {
      const p = b.payload as HeroPayload;
      setDraft({ ...base, eyebrow: p.eyebrow, title: p.title, cta: p.cta, href: p.href });
    } else {
      const p = b.payload as CollectionPayload;
      setDraft({
        ...base,
        title: p.title,
        href: p.href ?? '',
        products: p.productIds.map((id) => ({ id, title: id })),
      });
    }
  };

  const run = async (work: () => Promise<string>) => {
    setBusy(true);
    setNotice(null);
    try {
      const text = await work();
      setNotice({ kind: 'ok', text });
      setDraft(null);
      await load();
    } catch (err) {
      setNotice({
        kind: 'error',
        text: t('admin.cms.failed', { reason: err instanceof ApiError ? err.body.message : '' }),
      });
    } finally {
      setBusy(false);
    }
  };

  const save = () =>
    run(async () => {
      if (!draft) return '';
      const payload =
        draft.placement === 'hero'
          ? { eyebrow: draft.eyebrow, title: draft.title, cta: draft.cta, href: draft.href }
          : {
              title: draft.title,
              href: draft.href || null,
              productIds: draft.products.map((p) => p.id),
            };
      const schedule = { startsAt: toIso(draft.startsAt), endsAt: toIso(draft.endsAt) };
      if (draft.id) await updateCmsBlock(draft.id, { payload, ...schedule });
      else await createCmsBlock({ placement: draft.placement, payload, ...schedule });
      return t('admin.cms.saved');
    });

  const move = (b: CmsBlockView, dir: -1 | 1) => {
    const same = blocks.filter((x) => x.placement === b.placement);
    const i = same.findIndex((x) => x.id === b.id);
    const j = i + dir;
    if (j < 0 || j >= same.length) return;
    const ids = same.map((x) => x.id);
    [ids[i], ids[j]] = [ids[j]!, ids[i]!];
    void run(async () => {
      await reorderCmsBlocks(b.placement, ids);
      return t('admin.cms.reordered');
    });
  };

  const searchProducts = async () => {
    const page = await fetchAdminProducts({ q: search.trim(), pageSize: 10 });
    setFound(page.items);
  };

  const section = (placement: CmsPlacement) => {
    const rows = blocks.filter((b) => b.placement === placement);
    return (
      <section className="mt-6" data-testid={`cms-${placement}`}>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-bold">{t(`admin.cms.${placement}`)}</h2>
          <button
            type="button"
            onClick={() => setDraft(empty(placement))}
            className={`${button} bg-coral text-white`}
          >
            {t(`admin.cms.add.${placement}`)}
          </button>
        </div>
        {rows.length === 0 && <p className="text-sm text-muted">{t('admin.cms.none')}</p>}
        <ul className="divide-y divide-line rounded-card border border-line bg-white">
          {rows.map((b, i) => {
            const title = (b.payload as { title: string }).title;
            return (
              <li key={b.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                <div className="min-w-56 flex-1">
                  <p className="font-semibold">
                    {title}{' '}
                    <span
                      className={`ml-2 rounded-pill px-2 py-0.5 text-xs ${b.live ? 'bg-success/10 text-success' : 'bg-cream text-muted'}`}
                    >
                      {b.live ? t('admin.cms.live') : t('admin.cms.notLive')}
                    </span>
                  </p>
                  <p className="text-xs text-muted">
                    {b.startsAt
                      ? `${t('admin.cms.from')} ${formatDateTime(b.startsAt)}`
                      : t('admin.cms.always')}
                    {b.endsAt ? ` · ${t('admin.cms.until')} ${formatDateTime(b.endsAt)}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy || i === 0}
                  onClick={() => move(b, -1)}
                  className={small}
                  aria-label={t('admin.cms.up')}
                >
                  ↑
                </button>
                <button
                  type="button"
                  disabled={busy || i === rows.length - 1}
                  onClick={() => move(b, 1)}
                  className={small}
                  aria-label={t('admin.cms.down')}
                >
                  ↓
                </button>
                <button type="button" onClick={() => edit(b)} className={small}>
                  {t('admin.inventory.edit')}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await deleteCmsBlock(b.id);
                      return t('admin.cms.removed');
                    })
                  }
                  className={`${small} text-coral`}
                >
                  {t('admin.cms.remove')}
                </button>
              </li>
            );
          })}
        </ul>
      </section>
    );
  };

  return (
    <section>
      <h1 className="text-xl font-extrabold">{t('admin.cms.title')}</h1>
      <p className="mt-1 text-sm text-muted">{t('admin.cms.hint')}</p>
      {notice && (
        <p
          role={notice.kind === 'ok' ? 'status' : 'alert'}
          className={`my-4 rounded-card px-4 py-3 text-sm font-semibold ${
            notice.kind === 'ok' ? 'bg-success/10 text-success' : 'bg-coral-soft text-coral'
          }`}
        >
          {notice.text}
        </p>
      )}
      {state === 'loading' && (
        <p className="mt-4 text-sm text-muted" aria-busy>
          {t('admin.table.loading')}
        </p>
      )}
      {state === 'error' && (
        <p role="alert" className="mt-4 text-sm font-semibold text-coral">
          {t('admin.table.error')}
        </p>
      )}
      {draft && (
        <form
          className="mt-4 flex flex-col gap-3 rounded-card border border-line bg-white p-4"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <h2 className="font-bold">
            {draft.id ? t('admin.inventory.edit') : t(`admin.cms.add.${draft.placement}`)}
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {draft.placement === 'hero' && (
              <label className="flex flex-col gap-1 text-sm font-semibold">
                {t('admin.cms.eyebrow')}
                <input
                  required
                  value={draft.eyebrow}
                  onChange={(e) => setDraft({ ...draft, eyebrow: e.target.value })}
                  className={input}
                />
              </label>
            )}
            <label className="flex flex-col gap-1 text-sm font-semibold">
              {t('admin.cms.blockTitle')}
              <input
                required
                value={draft.title}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                className={input}
              />
            </label>
            {draft.placement === 'hero' && (
              <label className="flex flex-col gap-1 text-sm font-semibold">
                {t('admin.cms.cta')}
                <input
                  required
                  value={draft.cta}
                  onChange={(e) => setDraft({ ...draft, cta: e.target.value })}
                  className={input}
                />
              </label>
            )}
            <label className="flex flex-col gap-1 text-sm font-semibold">
              {t('admin.cms.href')}
              <input
                required={draft.placement === 'hero'}
                placeholder={t('admin.cms.hrefExample')}
                value={draft.href}
                onChange={(e) => setDraft({ ...draft, href: e.target.value })}
                className={input}
              />
            </label>
            <label className="flex flex-col gap-1 text-sm font-semibold">
              {t('admin.cms.startsAt')}
              <input
                type="datetime-local"
                value={draft.startsAt}
                onChange={(e) => setDraft({ ...draft, startsAt: e.target.value })}
                className={input}
              />
            </label>
            <label className="flex flex-col gap-1 text-sm font-semibold">
              {t('admin.cms.endsAt')}
              <input
                type="datetime-local"
                value={draft.endsAt}
                onChange={(e) => setDraft({ ...draft, endsAt: e.target.value })}
                className={input}
              />
            </label>
          </div>
          {draft.placement === 'collection' && (
            <div className="flex flex-col gap-2">
              <p className="text-sm font-semibold">{t('admin.cms.products')}</p>
              <ol className="flex flex-wrap gap-2 text-sm">
                {draft.products.map((p, i) => (
                  <li
                    key={p.id}
                    className="flex items-center gap-1 rounded-pill bg-cream px-3 py-1"
                  >
                    {i + 1}. {p.title}
                    <button
                      type="button"
                      aria-label={t('admin.cms.remove')}
                      onClick={() =>
                        setDraft({
                          ...draft,
                          products: draft.products.filter((x) => x.id !== p.id),
                        })
                      }
                      className="ml-1 font-bold"
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ol>
              <div className="flex flex-wrap gap-2">
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t('admin.products.search')}
                  aria-label={t('admin.products.search')}
                  className={`${input} sm:w-80`}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void searchProducts();
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={() => void searchProducts()}
                  className={`${button} border-2 border-ink`}
                >
                  {t('admin.orders.find')}
                </button>
              </div>
              {found.length > 0 && (
                <ul className="flex flex-wrap gap-2 text-sm">
                  {found
                    .filter((p) => !draft.products.some((x) => x.id === p.id))
                    .map((p) => (
                      <li key={p.id}>
                        <button
                          type="button"
                          disabled={draft.products.length >= 12}
                          onClick={() =>
                            setDraft({
                              ...draft,
                              products: [...draft.products, { id: p.id, title: p.title }],
                            })
                          }
                          className={small}
                        >
                          + {p.title}
                        </button>
                      </li>
                    ))}
                </ul>
              )}
            </div>
          )}
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={busy || (draft.placement === 'collection' && draft.products.length === 0)}
              className={`${button} bg-coral text-white`}
            >
              {t('admin.inventory.save')}
            </button>
            <button
              type="button"
              onClick={() => setDraft(null)}
              className={`${button} border-2 border-ink`}
            >
              {t('admin.inventory.cancel')}
            </button>
          </div>
        </form>
      )}
      {state === 'ready' && section('hero')}
      {state === 'ready' && section('collection')}
    </section>
  );
}
