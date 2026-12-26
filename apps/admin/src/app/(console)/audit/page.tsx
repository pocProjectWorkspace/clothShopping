'use client';

import { t } from '@kapda/catalog';
import type { AuditEntryView } from '@kapda/catalog';
import { useState } from 'react';

import { DataTable, FilterChips, formatDateTime, useList } from '@/components/DataTable';
import type { Column } from '@/components/DataTable';
import { fetchAuditLog } from '@/lib/admin-api';

const input = 'rounded-card border border-line bg-white px-3 py-2 text-sm';
const emptyFilters = { action: '', entityId: '', from: '', to: '' };

const toIso = (local: string) => (local ? new Date(local).toISOString() : undefined);

/** The audit log (ADM-2): every staff write, newest first, with filters on entity, action, record and time. */
export default function AuditPage() {
  const [entity, setEntity] = useState('');
  const [draft, setDraft] = useState(emptyFilters);
  const [filters, setFilters] = useState(emptyFilters);
  const [entities, setEntities] = useState<string[]>([]);
  const [total, setTotal] = useState(0);
  const list = useList(async () => {
    const page = await fetchAuditLog({
      entity,
      action: filters.action,
      entityId: filters.entityId,
      from: toIso(filters.from),
      to: toIso(filters.to),
      pageSize: 200,
    });
    setEntities(page.entities);
    setTotal(page.total);
    return page.items;
  }, [entity, filters]);

  const columns: Column<AuditEntryView>[] = [
    {
      key: 'at',
      header: t('admin.audit.when'),
      render: (e) => formatDateTime(e.at),
      sort: (a, b) => a.at.localeCompare(b.at),
    },
    {
      key: 'actor',
      header: t('admin.audit.actor'),
      render: (e) => (
        <span>
          {e.actor.name ?? '—'}
          <span className="block text-xs text-muted">{e.actor.phone ?? ''}</span>
        </span>
      ),
    },
    {
      key: 'action',
      header: t('admin.audit.action'),
      render: (e) => <code className="text-xs">{e.action}</code>,
      sort: (a, b) => a.action.localeCompare(b.action),
    },
    {
      key: 'record',
      header: t('admin.audit.record'),
      render: (e) => (
        <span>
          {e.entity}
          <span className="block max-w-[14rem] truncate text-xs text-muted" title={e.entityId}>
            {e.entityId}
          </span>
        </span>
      ),
    },
  ];

  return (
    <section>
      <h1 className="text-xl font-extrabold">{t('admin.audit.title')}</h1>
      <p className="mt-1 text-sm text-muted">{t('admin.audit.hint')}</p>
      <div className="mt-4">
        <FilterChips
          options={entities.map((e) => ({ value: e, label: e }))}
          value={entity}
          onChange={setEntity}
        />
      </div>
      <form
        className="mb-4 grid gap-3 sm:grid-cols-5"
        onSubmit={(e) => {
          e.preventDefault();
          setFilters(draft);
        }}
      >
        <label className="flex flex-col gap-1 text-sm font-semibold">
          {t('admin.audit.action')}
          <input
            value={draft.action}
            onChange={(e) => setDraft({ ...draft, action: e.target.value })}
            className={input}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          {t('admin.audit.entityId')}
          <input
            value={draft.entityId}
            onChange={(e) => setDraft({ ...draft, entityId: e.target.value })}
            className={input}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          {t('admin.audit.from')}
          <input
            type="datetime-local"
            value={draft.from}
            onChange={(e) => setDraft({ ...draft, from: e.target.value })}
            className={input}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          {t('admin.audit.to')}
          <input
            type="datetime-local"
            value={draft.to}
            onChange={(e) => setDraft({ ...draft, to: e.target.value })}
            className={input}
          />
        </label>
        <div className="flex items-end">
          <button
            type="submit"
            className="tap rounded-pill bg-ink px-4 text-sm font-bold text-white"
          >
            {t('admin.audit.apply')}
          </button>
        </div>
      </form>
      <p className="mb-2 text-xs text-muted" data-testid="audit-count">
        {t('admin.audit.count', { n: total })}
      </p>
      <DataTable
        columns={columns}
        rows={list.rows}
        rowKey={(e) => e.id}
        state={list.state}
        emptyHint={t('admin.audit.empty')}
        actions={(e) => (
          <details className="text-xs">
            <summary className="cursor-pointer font-semibold">{t('admin.audit.details')}</summary>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <div>
                <p className="font-semibold">{t('admin.audit.before')}</p>
                <pre className="max-w-xs overflow-auto rounded-card bg-sand p-2">
                  {JSON.stringify(e.before ?? null, null, 2)}
                </pre>
              </div>
              <div>
                <p className="font-semibold">{t('admin.audit.after')}</p>
                <pre className="max-w-xs overflow-auto rounded-card bg-sand p-2">
                  {JSON.stringify(e.after ?? null, null, 2)}
                </pre>
              </div>
            </div>
          </details>
        )}
      />
    </section>
  );
}
