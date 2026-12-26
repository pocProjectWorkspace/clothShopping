'use client';

import { formatMoney, t } from '@kapda/catalog';
import type { CouponView, Currency, MarketSettingsView } from '@kapda/catalog';
import { useEffect, useState } from 'react';

import { DataTable, formatDateTime } from '@/components/DataTable';
import type { Column } from '@/components/DataTable';
import {
  createCoupon,
  fetchCoupons,
  fetchMarketSettings,
  updateCoupon,
  updateMarketSettings,
} from '@/lib/admin-api';
import type { CouponBody } from '@/lib/admin-api';
import { ApiError } from '@/lib/api';

const input = 'rounded-card border border-line bg-white px-3 py-2 text-sm';
const button =
  'tap inline-flex items-center justify-center rounded-pill px-4 text-sm font-bold disabled:opacity-50';
const small = 'tap rounded-pill border border-line px-3 py-1 text-xs font-bold disabled:opacity-40';
const card = 'rounded-card border border-line bg-white p-4';

const toLocal = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const toIso = (local: string) => (local ? new Date(local).toISOString() : null);
const num = (s: string) => (s.trim() === '' ? null : Number(s));

type CouponDraft = {
  id?: string;
  code: string;
  kind: 'flat' | 'percent';
  value: string;
  maxDiscount: string;
  minOrder: string;
  startsAt: string;
  endsAt: string;
  usageLimit: string;
  perUserLimit: string;
  active: boolean;
};
const emptyCoupon: CouponDraft = {
  code: '',
  kind: 'flat',
  value: '',
  maxDiscount: '',
  minOrder: '0',
  startsAt: '',
  endsAt: '',
  usageLimit: '',
  perUserLimit: '',
  active: true,
};

/**
 * Coupons and fees for this market (ADM-1): the delivery fee, free-delivery threshold, COD
 * switch and cap, return window and the coupon table. Money is entered in minor units, as
 * everywhere in the console.
 */
export default function CouponsPage() {
  const [fees, setFees] = useState<MarketSettingsView | null>(null);
  const [feeDraft, setFeeDraft] = useState<Record<string, string> | null>(null);
  const [coupons, setCoupons] = useState<CouponView[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [draft, setDraft] = useState<CouponDraft | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const [f, c] = await Promise.all([fetchMarketSettings(), fetchCoupons()]);
    setFees(f);
    setCoupons(c);
    setState('ready');
  };
  useEffect(() => {
    load().catch(() => setState('error'));
  }, []);

  const run = async (work: () => Promise<string>) => {
    setBusy(true);
    setNotice(null);
    try {
      const text = await work();
      setNotice({ kind: 'ok', text });
      setDraft(null);
      setFeeDraft(null);
      await load();
    } catch (err) {
      setNotice({
        kind: 'error',
        text: t('admin.coupons.failed', {
          reason: err instanceof ApiError ? err.body.message : '',
        }),
      });
    } finally {
      setBusy(false);
    }
  };

  const currency = (fees?.currency ?? 'INR') as Currency;
  const money = (n: number) => formatMoney(n, currency);

  const editCoupon = (c: CouponView) =>
    setDraft({
      id: c.id,
      code: c.code,
      kind: c.kind,
      value: String(c.value),
      maxDiscount: c.maxDiscount === null ? '' : String(c.maxDiscount),
      minOrder: String(c.minOrder),
      startsAt: toLocal(c.startsAt),
      endsAt: toLocal(c.endsAt),
      usageLimit: c.usageLimit === null ? '' : String(c.usageLimit),
      perUserLimit: c.perUserLimit === null ? '' : String(c.perUserLimit),
      active: c.active,
    });

  const saveCoupon = () =>
    run(async () => {
      if (!draft) return '';
      const body: CouponBody = {
        code: draft.code.trim().toUpperCase(),
        kind: draft.kind,
        value: Number(draft.value),
        maxDiscount: num(draft.maxDiscount),
        minOrder: Number(draft.minOrder || 0),
        startsAt: toIso(draft.startsAt),
        endsAt: toIso(draft.endsAt),
        usageLimit: num(draft.usageLimit),
        perUserLimit: num(draft.perUserLimit),
        active: draft.active,
      };
      if (draft.id) {
        const { code: _code, kind: _kind, ...patch } = body;
        await updateCoupon(draft.id, patch);
      } else {
        await createCoupon(body);
      }
      return t('admin.coupons.saved', { code: body.code });
    });

  const saveFees = () =>
    run(async () => {
      if (!feeDraft || !fees) return '';
      await updateMarketSettings({
        deliveryFee: Number(feeDraft['deliveryFee']),
        freeDeliveryThreshold: Number(feeDraft['freeDeliveryThreshold']),
        returnWindowDays: Number(feeDraft['returnWindowDays']),
        codAvailable: feeDraft['codAvailable'] === 'true',
        codMaxOrderValue: num(feeDraft['codMaxOrderValue'] ?? ''),
        codExcludedLocations: (feeDraft['codExcludedLocations'] ?? '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      });
      return t('admin.fees.saved');
    });

  const columns: Column<CouponView>[] = [
    {
      key: 'code',
      header: t('admin.coupons.code'),
      render: (c) => <span className="font-semibold">{c.code}</span>,
    },
    {
      key: 'terms',
      header: t('admin.coupons.terms'),
      render: (c) => (
        <span>
          {c.kind === 'percent'
            ? t('admin.coupons.percentOff', { value: c.value })
            : t('admin.coupons.flatOff', { value: money(c.value) })}
          {c.maxDiscount !== null &&
            ` · ${t('admin.coupons.cap', { value: money(c.maxDiscount) })}`}
          {c.minOrder > 0 && ` · ${t('admin.coupons.minOrder', { value: money(c.minOrder) })}`}
        </span>
      ),
    },
    {
      key: 'schedule',
      header: t('admin.coupons.schedule'),
      render: (c) =>
        c.startsAt || c.endsAt
          ? `${c.startsAt ? formatDateTime(c.startsAt) : '…'} → ${c.endsAt ? formatDateTime(c.endsAt) : '…'}`
          : t('admin.cms.always'),
    },
    {
      key: 'limits',
      header: t('admin.coupons.limits'),
      render: (c) =>
        [
          c.usageLimit !== null ? t('admin.coupons.total', { n: c.usageLimit }) : null,
          c.perUserLimit !== null ? t('admin.coupons.perUser', { n: c.perUserLimit }) : null,
        ]
          .filter(Boolean)
          .join(' · ') || '—',
    },
    { key: 'uses', header: t('admin.coupons.uses'), render: (c) => c.uses, align: 'right' },
    {
      key: 'active',
      header: t('admin.coupons.active'),
      render: (c) => (c.active ? t('admin.coupons.on') : t('admin.coupons.off')),
    },
  ];

  return (
    <section>
      <h1 className="text-xl font-extrabold">{t('admin.coupons.title')}</h1>
      <p className="mt-1 text-sm text-muted">{t('admin.coupons.hint')}</p>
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

      {fees && (
        <section className={`${card} mt-4`} data-testid="fees-card">
          <div className="flex items-center justify-between">
            <h2 className="font-bold">{t('admin.fees.title')}</h2>
            {!feeDraft && (
              <button
                type="button"
                onClick={() =>
                  setFeeDraft({
                    deliveryFee: String(fees.deliveryFee),
                    freeDeliveryThreshold: String(fees.freeDeliveryThreshold),
                    returnWindowDays: String(fees.returnWindowDays),
                    codAvailable: String(fees.codAvailable),
                    codMaxOrderValue:
                      fees.codMaxOrderValue === null ? '' : String(fees.codMaxOrderValue),
                    codExcludedLocations: fees.codExcludedLocations.join(', '),
                  })
                }
                className={small}
              >
                {t('admin.inventory.edit')}
              </button>
            )}
          </div>
          {!feeDraft && (
            <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
              <dt className="text-muted">{t('admin.fees.deliveryFee')}</dt>
              <dd className="sm:col-span-2">{money(fees.deliveryFee)}</dd>
              <dt className="text-muted">{t('admin.fees.freeDeliveryThreshold')}</dt>
              <dd className="sm:col-span-2">{money(fees.freeDeliveryThreshold)}</dd>
              <dt className="text-muted">{t('admin.fees.returnWindowDays')}</dt>
              <dd className="sm:col-span-2">{fees.returnWindowDays}</dd>
              <dt className="text-muted">{t('admin.fees.codAvailable')}</dt>
              <dd className="sm:col-span-2">
                {fees.codAvailable ? t('admin.coupons.on') : t('admin.coupons.off')}
              </dd>
              <dt className="text-muted">{t('admin.fees.codMaxOrderValue')}</dt>
              <dd className="sm:col-span-2">
                {fees.codMaxOrderValue === null ? '—' : money(fees.codMaxOrderValue)}
              </dd>
              <dt className="text-muted">{t('admin.fees.codExcludedLocations')}</dt>
              <dd className="sm:col-span-2">{fees.codExcludedLocations.join(', ') || '—'}</dd>
            </dl>
          )}
          {feeDraft && (
            <form
              className="mt-3 grid gap-3 sm:grid-cols-3"
              onSubmit={(e) => {
                e.preventDefault();
                void saveFees();
              }}
            >
              {(
                [
                  ['deliveryFee', t('admin.fees.deliveryFeeMinor', { currency })],
                  [
                    'freeDeliveryThreshold',
                    t('admin.fees.freeDeliveryThresholdMinor', { currency }),
                  ],
                  ['returnWindowDays', t('admin.fees.returnWindowDays')],
                  ['codMaxOrderValue', t('admin.fees.codMaxOrderValueMinor', { currency })],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex flex-col gap-1 text-sm font-semibold">
                  {label}
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={feeDraft[key] ?? ''}
                    onChange={(e) => setFeeDraft({ ...feeDraft, [key]: e.target.value })}
                    className={input}
                  />
                </label>
              ))}
              <label className="flex flex-col gap-1 text-sm font-semibold">
                {t('admin.fees.codAvailable')}
                <select
                  value={feeDraft['codAvailable']}
                  onChange={(e) => setFeeDraft({ ...feeDraft, codAvailable: e.target.value })}
                  className={input}
                >
                  <option value="true">{t('admin.coupons.on')}</option>
                  <option value="false">{t('admin.coupons.off')}</option>
                </select>
              </label>
              <label className="flex flex-col gap-1 text-sm font-semibold sm:col-span-3">
                {t('admin.fees.codExcludedLocationsHint')}
                <input
                  value={feeDraft['codExcludedLocations'] ?? ''}
                  onChange={(e) =>
                    setFeeDraft({ ...feeDraft, codExcludedLocations: e.target.value })
                  }
                  className={input}
                />
              </label>
              <div className="flex gap-2 sm:col-span-3">
                <button type="submit" disabled={busy} className={`${button} bg-coral text-white`}>
                  {t('admin.inventory.save')}
                </button>
                <button
                  type="button"
                  onClick={() => setFeeDraft(null)}
                  className={`${button} border-2 border-ink`}
                >
                  {t('admin.inventory.cancel')}
                </button>
              </div>
            </form>
          )}
        </section>
      )}

      {state === 'ready' && (
        <section className="mt-6">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-bold">{t('admin.coupons.list')}</h2>
            <button
              type="button"
              onClick={() => setDraft(emptyCoupon)}
              className={`${button} bg-coral text-white`}
            >
              {t('admin.coupons.add')}
            </button>
          </div>
          {draft && (
            <form
              className={`${card} mb-4 grid gap-3 sm:grid-cols-3`}
              onSubmit={(e) => {
                e.preventDefault();
                void saveCoupon();
              }}
            >
              <label className="flex flex-col gap-1 text-sm font-semibold">
                {t('admin.coupons.code')}
                <input
                  required
                  disabled={!!draft.id}
                  value={draft.code}
                  onChange={(e) => setDraft({ ...draft, code: e.target.value.toUpperCase() })}
                  className={input}
                />
              </label>
              <label className="flex flex-col gap-1 text-sm font-semibold">
                {t('admin.coupons.kind')}
                <select
                  disabled={!!draft.id}
                  value={draft.kind}
                  onChange={(e) =>
                    setDraft({ ...draft, kind: e.target.value as 'flat' | 'percent' })
                  }
                  className={input}
                >
                  <option value="flat">{t('admin.coupons.kind.flat', { currency })}</option>
                  <option value="percent">{t('admin.coupons.kind.percent')}</option>
                </select>
              </label>
              <label className="flex flex-col gap-1 text-sm font-semibold">
                {t('admin.coupons.value')}
                <input
                  required
                  type="number"
                  min={1}
                  step={1}
                  value={draft.value}
                  onChange={(e) => setDraft({ ...draft, value: e.target.value })}
                  className={input}
                />
              </label>
              <label className="flex flex-col gap-1 text-sm font-semibold">
                {t('admin.coupons.maxDiscount', { currency })}
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={draft.maxDiscount}
                  onChange={(e) => setDraft({ ...draft, maxDiscount: e.target.value })}
                  className={input}
                />
              </label>
              <label className="flex flex-col gap-1 text-sm font-semibold">
                {t('admin.coupons.minOrderMinor', { currency })}
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={draft.minOrder}
                  onChange={(e) => setDraft({ ...draft, minOrder: e.target.value })}
                  className={input}
                />
              </label>
              <label className="flex flex-col gap-1 text-sm font-semibold">
                {t('admin.coupons.active')}
                <select
                  value={String(draft.active)}
                  onChange={(e) => setDraft({ ...draft, active: e.target.value === 'true' })}
                  className={input}
                >
                  <option value="true">{t('admin.coupons.on')}</option>
                  <option value="false">{t('admin.coupons.off')}</option>
                </select>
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
              <label className="flex flex-col gap-1 text-sm font-semibold">
                {t('admin.coupons.usageLimit')}
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={draft.usageLimit}
                  onChange={(e) => setDraft({ ...draft, usageLimit: e.target.value })}
                  className={input}
                />
              </label>
              <label className="flex flex-col gap-1 text-sm font-semibold">
                {t('admin.coupons.perUserLimit')}
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={draft.perUserLimit}
                  onChange={(e) => setDraft({ ...draft, perUserLimit: e.target.value })}
                  className={input}
                />
              </label>
              <div className="flex gap-2 sm:col-span-3">
                <button type="submit" disabled={busy} className={`${button} bg-coral text-white`}>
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
          <DataTable
            columns={columns}
            rows={coupons}
            rowKey={(c) => c.id}
            state="ready"
            emptyHint={t('admin.coupons.empty')}
            actions={(c) => (
              <div className="flex gap-2">
                <button type="button" onClick={() => editCoupon(c)} className={small}>
                  {t('admin.inventory.edit')}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await updateCoupon(c.id, { active: !c.active });
                      return t('admin.coupons.saved', { code: c.code });
                    })
                  }
                  className={small}
                >
                  {c.active ? t('admin.coupons.switchOff') : t('admin.coupons.switchOn')}
                </button>
              </div>
            )}
          />
        </section>
      )}
    </section>
  );
}
