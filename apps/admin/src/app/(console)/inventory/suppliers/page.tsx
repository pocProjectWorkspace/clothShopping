'use client';

import { t } from '@kapda/catalog';
import type { SupplierView } from '@kapda/catalog';
import Link from 'next/link';
import { useState } from 'react';

import { DataTable, useList } from '@/components/DataTable';
import type { Column } from '@/components/DataTable';
import { createSupplier, fetchSuppliers, updateSupplier } from '@/lib/admin-api';
import type { SupplierBody } from '@/lib/admin-api';
import { ApiError } from '@/lib/api';

const input = 'rounded-card border border-line bg-white px-3 py-2 text-base';
const button =
  'tap inline-flex items-center justify-center rounded-pill px-4 text-sm font-bold disabled:opacity-50';

interface Draft {
  name: string;
  person: string;
  email: string;
  phone: string;
  address: string;
  taxId: string;
  active: boolean;
}
const empty: Draft = {
  name: '',
  person: '',
  email: '',
  phone: '',
  address: '',
  taxId: '',
  active: true,
};

function toDraft(s: SupplierView): Draft {
  return {
    name: s.name,
    person: s.contact.person ?? '',
    email: s.contact.email ?? '',
    phone: s.contact.phone ?? '',
    address: s.contact.address ?? '',
    taxId: s.taxId ?? '',
    active: s.active,
  };
}

function toBody(d: Draft): SupplierBody {
  const contact: NonNullable<SupplierBody['contact']> = {};
  if (d.person.trim()) contact.person = d.person.trim();
  if (d.email.trim()) contact.email = d.email.trim();
  if (d.phone.trim()) contact.phone = d.phone.trim();
  if (d.address.trim()) contact.address = d.address.trim();
  return { name: d.name.trim(), contact, taxId: d.taxId.trim() || null, active: d.active };
}

export default function SuppliersPage() {
  const [showInactive, setShowInactive] = useState(false);
  const list = useList(() => fetchSuppliers(showInactive), [showInactive]);
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const [draft, setDraft] = useState<Draft>(empty);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const save = async () => {
    if (editing === null) return;
    setBusy(true);
    setNotice(null);
    try {
      const saved =
        editing === 'new'
          ? await createSupplier(toBody(draft))
          : await updateSupplier(editing, toBody(draft));
      setEditing(null);
      setNotice({ kind: 'ok', text: t('admin.inventory.supplierSaved', { name: saved.name }) });
      list.reload();
    } catch (err) {
      setNotice({
        kind: 'error',
        text: t('admin.inventory.failed', {
          reason: err instanceof ApiError ? err.body.message : '',
        }),
      });
    } finally {
      setBusy(false);
    }
  };

  const field = (
    key: keyof Omit<Draft, 'active'>,
    label: string,
    extra: Record<string, unknown> = {},
  ) => (
    <label className="flex flex-col gap-1 text-sm font-semibold">
      {label}
      <input
        value={draft[key]}
        onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
        className={`${input} w-56`}
        {...extra}
      />
    </label>
  );

  const form = (label: string) => (
    <form
      aria-label={label}
      className="flex flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      {field('name', t('admin.inventory.supplierName'), { required: true, maxLength: 160 })}
      {field('person', t('admin.inventory.supplierPerson'), { maxLength: 120 })}
      {field('email', t('admin.inventory.supplierEmail'), { type: 'email', maxLength: 254 })}
      {field('phone', t('admin.inventory.supplierPhone'), { maxLength: 32 })}
      {field('address', t('admin.inventory.supplierAddress'), { maxLength: 500 })}
      {field('taxId', t('admin.inventory.supplierTaxId'), { maxLength: 40 })}
      <label className="flex items-center gap-2 pb-2 text-sm font-semibold">
        <input
          type="checkbox"
          checked={draft.active}
          onChange={(e) => setDraft({ ...draft, active: e.target.checked })}
          className="size-4 accent-coral"
        />
        {t('admin.inventory.supplierActive')}
      </label>
      <button
        type="submit"
        disabled={busy || !draft.name.trim()}
        className={`${button} bg-ink text-white`}
      >
        {t('admin.inventory.save')}
      </button>
      <button
        type="button"
        onClick={() => setEditing(null)}
        className={`${button} border-2 border-ink`}
      >
        {t('admin.inventory.cancel')}
      </button>
    </form>
  );

  const columns: Column<SupplierView>[] = [
    {
      key: 'name',
      header: t('admin.inventory.supplierName'),
      render: (r) => <span className="font-semibold">{r.name}</span>,
      sort: (a, b) => a.name.localeCompare(b.name),
    },
    {
      key: 'person',
      header: t('admin.inventory.supplierPerson'),
      render: (r) => r.contact.person ?? '—',
    },
    {
      key: 'email',
      header: t('admin.inventory.supplierEmail'),
      render: (r) => r.contact.email ?? '—',
    },
    {
      key: 'phone',
      header: t('admin.inventory.supplierPhone'),
      render: (r) => r.contact.phone ?? '—',
    },
    { key: 'taxId', header: t('admin.inventory.supplierTaxId'), render: (r) => r.taxId ?? '—' },
    {
      key: 'active',
      header: t('admin.inventory.supplierActive'),
      render: (r) => (r.active ? '✓' : '—'),
    },
  ];

  return (
    <section>
      <p className="text-sm">
        <Link href="/inventory" className="underline">
          {t('admin.inventory.title')}
        </Link>
      </p>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold">{t('admin.inventory.suppliers')}</h1>
          <p className="mt-1 mb-4 text-sm text-muted">{t('admin.inventory.suppliersHint')}</p>
        </div>
        <button
          type="button"
          onClick={() => {
            setDraft(empty);
            setEditing('new');
            setNotice(null);
          }}
          className={`${button} bg-coral text-white`}
        >
          {t('admin.inventory.addSupplier')}
        </button>
      </div>
      <label className="mb-4 flex items-center gap-2 text-sm font-semibold">
        <input
          type="checkbox"
          checked={showInactive}
          onChange={(e) => setShowInactive(e.target.checked)}
          className="size-4 accent-coral"
        />
        {t('admin.inventory.showInactive')}
      </label>
      {notice && (
        <p
          role="status"
          className={`mb-4 rounded-card px-4 py-3 text-sm font-semibold ${
            notice.kind === 'ok' ? 'bg-success/10 text-success' : 'bg-coral-soft text-coral'
          }`}
        >
          {notice.text}
        </p>
      )}
      {editing === 'new' && (
        <div className="mb-4 rounded-card border border-line bg-white p-4">
          {form(t('admin.inventory.addSupplier'))}
        </div>
      )}
      <DataTable
        columns={columns}
        rows={list.rows}
        rowKey={(r) => r.id}
        state={list.state}
        emptyHint={t('admin.inventory.suppliersEmpty')}
        onRetry={list.reload}
        actions={(r) => (
          <button
            type="button"
            onClick={() => {
              setDraft(toDraft(r));
              setEditing(r.id);
              setNotice(null);
            }}
            className={`${button} border-2 border-ink`}
            aria-label={`${t('admin.inventory.edit')} ${r.name}`}
          >
            {t('admin.inventory.edit')}
          </button>
        )}
        expanded={(r) => (editing === r.id ? form(`${t('admin.inventory.edit')} ${r.name}`) : null)}
      />
    </section>
  );
}
