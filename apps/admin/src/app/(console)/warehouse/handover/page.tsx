'use client';

import { formatMoney, t } from '@kapda/catalog';
import type { CourierHandoverView, Currency, HandoverParcelView } from '@kapda/catalog';
import Link from 'next/link';
import { useState } from 'react';

import { formatDateTime, useList } from '@/components/DataTable';
import { fetchHandoverQueue, handOverParcels } from '@/lib/admin-api';
import { ApiError } from '@/lib/api';

const button =
  'tap inline-flex items-center justify-center rounded-pill px-4 text-sm font-bold disabled:opacity-50';
const table = 'w-full rounded-card border border-line bg-white text-sm';
const head = 'bg-cream text-left text-xs tracking-wide text-muted uppercase';

/**
 * Courier handover (FUL-1). Packed parcels are grouped by courier; staff tick what the driver
 * takes and hand them over, which prints a manifest for the driver to sign. Orders move to
 * shipped on the courier's own first scan, not here.
 */
export default function HandoverPage() {
  const list = useList(fetchHandoverQueue, []);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [manifest, setManifest] = useState<CourierHandoverView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const couriers = [...new Set(list.rows.map((p) => p.courier))];
  const toggle = (id: string) => {
    const next = new Set(picked);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setPicked(next);
  };
  const toggleCourier = (courier: string, on: boolean) => {
    const next = new Set(picked);
    for (const p of list.rows) {
      if (p.courier !== courier) continue;
      if (on) next.add(p.shipmentId);
      else next.delete(p.shipmentId);
    }
    setPicked(next);
  };
  const pickedCouriers = new Set(
    list.rows.filter((p) => picked.has(p.shipmentId)).map((p) => p.courier),
  );

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const m = await handOverParcels([...picked]);
      setManifest(m);
      setPicked(new Set());
      list.setRows(list.rows.filter((p) => !m.parcels.some((x) => x.shipmentId === p.shipmentId)));
    } catch (err) {
      setError(err instanceof ApiError ? err.body.message : t('admin.table.error'));
    } finally {
      setBusy(false);
    }
  };

  if (manifest) {
    return (
      <section>
        <div className="flex flex-wrap items-start justify-between gap-3 print:hidden">
          <Link href="/warehouse" className="text-sm text-muted underline">
            {t('admin.queue.title')}
          </Link>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className={`${button} border-2 border-ink`}
            >
              {t('admin.handover.print')}
            </button>
            <button
              type="button"
              onClick={() => setManifest(null)}
              className={`${button} bg-coral text-white`}
            >
              {t('admin.handover.backToQueue')}
            </button>
          </div>
        </div>
        <h1 className="text-xl font-extrabold">
          {t('admin.handover.manifestTitle', { courier: manifest.courier })}
        </h1>
        <p className="mt-1 mb-4 text-sm text-muted">
          {formatDateTime(manifest.handedAt)} ·{' '}
          {t('admin.handover.parcelCount', { count: manifest.parcelCount })} · {manifest.id}
        </p>
        <ParcelTable parcels={manifest.parcels} />
        <div className="mt-8 grid gap-8 text-sm sm:grid-cols-2">
          <p className="border-t border-ink pt-2">{t('admin.handover.signedWarehouse')}</p>
          <p className="border-t border-ink pt-2">{t('admin.handover.signedCourier')}</p>
        </div>
      </section>
    );
  }

  return (
    <section>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/warehouse" className="text-sm text-muted underline">
            {t('admin.queue.title')}
          </Link>
          <h1 className="text-xl font-extrabold">{t('admin.handover.title')}</h1>
          <p className="mt-1 text-sm text-muted">{t('admin.handover.hint')}</p>
        </div>
        <button
          type="button"
          disabled={busy || picked.size === 0 || pickedCouriers.size !== 1}
          onClick={() => void submit()}
          className={`${button} bg-coral text-white`}
        >
          {t('admin.handover.handOver', { count: picked.size })}
        </button>
      </div>
      {pickedCouriers.size > 1 && (
        <p className="mt-2 text-sm font-semibold text-coral">{t('admin.handover.oneCourier')}</p>
      )}
      {error && (
        <p
          role="alert"
          className="my-3 rounded-card bg-coral-soft px-4 py-3 text-sm font-semibold text-coral"
        >
          {error}
        </p>
      )}
      {list.state === 'loading' && (
        <p className="mt-4 text-sm text-muted" aria-busy>
          {t('admin.table.loading')}
        </p>
      )}
      {list.state === 'error' && (
        <p role="alert" className="mt-4 text-sm font-semibold text-coral">
          {t('admin.table.error')}
        </p>
      )}
      {list.state === 'ready' && list.rows.length === 0 && (
        <p className="mt-4 text-sm text-muted">{t('admin.handover.empty')}</p>
      )}
      {couriers.map((courier) => {
        const parcels = list.rows.filter((p) => p.courier === courier);
        const all = parcels.every((p) => picked.has(p.shipmentId));
        return (
          <div key={courier} className="mt-4">
            <label className="mb-2 flex items-center gap-2 text-sm font-bold">
              <input
                type="checkbox"
                checked={all}
                onChange={(e) => toggleCourier(courier, e.target.checked)}
              />
              {courier} · {t('admin.handover.parcelCount', { count: parcels.length })}
            </label>
            <ParcelTable parcels={parcels} pick={{ picked, toggle }} />
          </div>
        );
      })}
    </section>
  );
}

function ParcelTable({
  parcels,
  pick,
}: {
  parcels: HandoverParcelView[];
  pick?: { picked: Set<string>; toggle: (id: string) => void };
}) {
  return (
    <table className={table} data-testid="handover-parcels">
      <thead className={head}>
        <tr>
          {pick && <th className="px-4 py-2 print:hidden" />}
          <th className="px-4 py-2">{t('admin.handover.awb')}</th>
          <th className="px-4 py-2">{t('admin.queue.order')}</th>
          <th className="px-4 py-2">{t('admin.handover.packed')}</th>
          <th className="px-4 py-2 text-right">{t('admin.handover.cod')}</th>
        </tr>
      </thead>
      <tbody>
        {parcels.map((p) => (
          <tr key={p.shipmentId} className="border-t border-line">
            {pick && (
              <td className="px-4 py-2 print:hidden">
                <input
                  type="checkbox"
                  aria-label={p.awb}
                  checked={pick.picked.has(p.shipmentId)}
                  onChange={() => pick.toggle(p.shipmentId)}
                />
              </td>
            )}
            <td className="px-4 py-2 font-semibold">{p.awb}</td>
            <td className="px-4 py-2">{p.number}</td>
            <td className="px-4 py-2">{formatDateTime(p.packedAt)}</td>
            <td className="px-4 py-2 text-right">
              {p.codAmount > 0 ? formatMoney(p.codAmount, p.currency as Currency) : '—'}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
