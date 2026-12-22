'use client';

import { t } from '@kapda/catalog';
import type { MessageKey, OrderView, ProductDetailView, ReturnView } from '@kapda/catalog';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { ApiError } from '@/lib/api';
import { useSession } from '@/lib/auth';
import { fetchOrder } from '@/lib/checkout';
import { fetchProduct, requestReturn, uploadReturnPhoto } from '@/lib/orders';
import { MAX_RETURN_PHOTOS, MAX_RETURN_PHOTO_BYTES, remainingToReturn } from '@/lib/orders.logic';

const REASONS: ReturnView['reason'][] = [
  'size_fit',
  'damaged',
  'defective',
  'not_as_described',
  'wrong_item',
  'changed_mind',
];

type Kind = 'return' | 'exchange';
type State = { kind: 'loading' } | { kind: 'ready'; order: OrderView } | { kind: 'missing' };
interface Line {
  quantity: number;
  replacementVariantId: string;
}

const input =
  'w-full rounded-card border border-line bg-white px-3 py-2 text-base text-ink focus:border-coral focus:outline-none';

/** Pick items, say why, add photos, and for an exchange choose the new size (ORD-2). */
export function ReturnRequestView({ orderId }: { orderId: string }) {
  const router = useRouter();
  const session = useSession();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [kind, setKind] = useState<Kind>('return');
  const [lines, setLines] = useState<Record<string, Line>>({});
  const [reason, setReason] = useState<ReturnView['reason']>('size_fit');
  const [note, setNote] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [products, setProducts] = useState<Record<string, ProductDetailView | null>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (session.status !== 'signed_in') return;
    let cancelled = false;
    fetchOrder(orderId)
      .then((order) => !cancelled && setState({ kind: 'ready', order }))
      .catch(() => !cancelled && setState({ kind: 'missing' }));
    return () => {
      cancelled = true;
    };
  }, [session.status, orderId]);

  // Sibling sizes for an exchange, one product fetch per distinct product among the chosen items.
  useEffect(() => {
    if (kind !== 'exchange' || state.kind !== 'ready') return;
    const slugs = new Set(state.order.items.filter((i) => lines[i.id]).map((i) => i.productSlug));
    for (const slug of slugs) {
      if (slug in products) continue;
      setProducts((p) => ({ ...p, [slug]: null }));
      fetchProduct(slug)
        .then((product) => setProducts((p) => ({ ...p, [slug]: product })))
        .catch(() => setProducts((p) => ({ ...p, [slug]: null })));
    }
  }, [kind, state, lines, products]);

  const header = <PageHeader title={t('return.title')} backHref={`/orders/${orderId}`} />;

  if (session.status === 'guest') {
    return (
      <>
        {header}
        <EmptyState
          title={t('orders.title')}
          hint={t('orders.signInHint')}
          action={{ href: `/login?next=/orders/${orderId}/return`, label: t('account.signIn') }}
        />
      </>
    );
  }
  if (state.kind === 'missing') {
    return (
      <>
        {header}
        <EmptyState
          title={t('orders.notFound')}
          hint={t('error.retry')}
          action={{ href: '/orders', label: t('orders.title') }}
        />
      </>
    );
  }
  if (state.kind === 'loading') {
    return (
      <>
        {header}
        <div className="px-4" aria-busy>
          <div className="h-40 animate-pulse rounded-card bg-line" />
        </div>
      </>
    );
  }
  const { order } = state;
  if (!order.canReturn) {
    return (
      <>
        {header}
        <EmptyState
          title={t('return.closed')}
          hint={t('return.closedHint')}
          action={{ href: `/orders/${orderId}`, label: t('return.back') }}
        />
      </>
    );
  }

  const remaining = remainingToReturn(order);
  const returnable = order.items.filter((i) => (remaining.get(i.id) ?? 0) > 0);
  const chosen = returnable.filter((i) => lines[i.id]);
  const toggle = (id: string) =>
    setLines((l) => {
      const next = { ...l };
      if (next[id]) delete next[id];
      else next[id] = { quantity: 1, replacementVariantId: '' };
      return next;
    });

  const submit = async () => {
    setError(null);
    if (chosen.length === 0) return setError(t('return.pickItem'));
    if (kind === 'exchange' && chosen.some((i) => !lines[i.id]!.replacementVariantId)) {
      return setError(t('return.pickSizes'));
    }
    setBusy(true);
    try {
      const photos: string[] = [];
      for (const file of files) photos.push(await uploadReturnPhoto(order.id, file));
      await requestReturn(order.id, {
        kind,
        reason,
        ...(note.trim() ? { note: note.trim() } : {}),
        photos,
        items: chosen.map((i) => ({
          orderItemId: i.id,
          quantity: lines[i.id]!.quantity,
          ...(kind === 'exchange'
            ? { replacementVariantId: lines[i.id]!.replacementVariantId }
            : {}),
        })),
      });
      router.push(`/orders/${order.id}`);
    } catch (err) {
      const reasonText = err instanceof ApiError ? err.body.message : '';
      setError(t('return.failed', { reason: reasonText }));
      setBusy(false);
    }
  };

  return (
    <>
      {header}
      <form
        className="flex flex-col gap-6 px-4 pb-32"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <fieldset className="min-w-0">
          <legend className="mb-2 text-base font-bold">{t('return.kind')}</legend>
          <div className="flex flex-col gap-2">
            {(['return', 'exchange'] as const).map((k) => (
              <label
                key={k}
                className={`tap flex items-center gap-3 rounded-card border-2 bg-white px-4 ${
                  kind === k ? 'border-coral' : 'border-line'
                }`}
              >
                <input
                  type="radio"
                  name="kind"
                  value={k}
                  checked={kind === k}
                  onChange={() => setKind(k)}
                  className="accent-coral"
                />
                <span className="font-semibold text-ink">
                  {k === 'return' ? t('return.kindReturn') : t('return.kindExchange')}
                </span>
              </label>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted">
            {kind === 'return' ? t('return.refundNote') : t('return.exchangeNote')}
          </p>
        </fieldset>

        <fieldset className="min-w-0">
          <legend className="mb-2 text-base font-bold">{t('return.items')}</legend>
          <ul className="flex flex-col gap-2">
            {returnable.map((item) => {
              const line = lines[item.id];
              const max = remaining.get(item.id) ?? 0;
              const product = products[item.productSlug];
              const sizes = product?.variants.filter(
                (v) => v.colour === item.colour && v.id !== item.variantId,
              );
              return (
                <li
                  key={item.id}
                  className={`rounded-card border-2 bg-white p-3 ${line ? 'border-coral' : 'border-line'}`}
                >
                  <label className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      checked={Boolean(line)}
                      onChange={() => toggle(item.id)}
                      className="mt-1 size-5 accent-coral"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold text-ink">{item.title}</span>
                      <span className="text-sm text-muted">
                        {t('bag.size', { size: item.size })}
                      </span>
                    </span>
                  </label>
                  {line && (
                    <div className="mt-3 grid grid-cols-2 gap-3">
                      {max > 1 && (
                        <label className="text-sm text-muted">
                          {t('return.quantity')}
                          <select
                            className={input}
                            value={line.quantity}
                            onChange={(e) =>
                              setLines((l) => ({
                                ...l,
                                [item.id]: { ...line, quantity: Number(e.target.value) },
                              }))
                            }
                          >
                            {Array.from({ length: max }, (_, n) => n + 1).map((n) => (
                              <option key={n} value={n}>
                                {n}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                      {kind === 'exchange' && (
                        <label className="text-sm text-muted">
                          {t('return.replacementSize')}
                          <select
                            className={input}
                            required
                            value={line.replacementVariantId}
                            onChange={(e) =>
                              setLines((l) => ({
                                ...l,
                                [item.id]: { ...line, replacementVariantId: e.target.value },
                              }))
                            }
                          >
                            <option value="">
                              {sizes ? t('product.selectSize') : t('return.replacementLoading')}
                            </option>
                            {sizes?.map((v) => (
                              <option key={v.id} value={v.id}>
                                {v.size}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </fieldset>

        <label className="block">
          <span className="mb-2 block text-base font-bold">{t('return.reason')}</span>
          <select
            className={input}
            value={reason}
            onChange={(e) => setReason(e.target.value as ReturnView['reason'])}
          >
            {REASONS.map((r) => (
              <option key={r} value={r}>
                {t(`return.reason.${r}` as MessageKey)}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="mb-2 block text-base font-bold">{t('return.note')}</span>
          <textarea
            className={input}
            rows={3}
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>

        <label className="block">
          <span className="mb-1 block text-base font-bold">{t('return.photos')}</span>
          <span className="mb-2 block text-xs text-muted">{t('return.photosHint')}</span>
          <input
            type="file"
            accept="image/*"
            multiple
            className="block w-full text-sm text-muted"
            onChange={(e) => {
              const picked = Array.from(e.target.files ?? []).slice(0, MAX_RETURN_PHOTOS);
              if (picked.some((f) => f.size > MAX_RETURN_PHOTO_BYTES)) {
                setError(t('return.photoTooLarge'));
                setFiles([]);
                e.target.value = '';
                return;
              }
              setError(null);
              setFiles(picked);
            }}
          />
        </label>

        {error && (
          <p role="alert" className="text-sm text-coral">
            {error}
          </p>
        )}

        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white/95 p-3 backdrop-blur md:static md:border-0 md:bg-transparent md:p-0">
          <button
            type="submit"
            disabled={busy}
            className="tap mx-auto flex w-full max-w-md items-center justify-center rounded-pill bg-coral px-6 font-bold text-white disabled:opacity-60"
          >
            {busy
              ? t('return.submitting')
              : t('return.submit', { kind: t(`orders.returnKind.${kind}` as MessageKey) })}
          </button>
        </div>
      </form>
    </>
  );
}
