'use client';

import { t } from '@kapda/catalog';
import type { MessageKey, PublicUserView } from '@kapda/catalog';
import { useState } from 'react';

import { DataTable, useList } from '@/components/DataTable';
import type { Column } from '@/components/DataTable';
import { fetchStaff, inviteStaff, updateStaffRoles } from '@/lib/admin-api';
import { ApiError } from '@/lib/api';
import { useSessionStore } from '@/store/session';

const STAFF_ROLES = ['admin', 'catalogue', 'warehouse', 'support', 'finance'] as const;
const input = 'rounded-card border border-line bg-white px-3 py-2 text-sm';
const button =
  'tap inline-flex items-center justify-center rounded-pill px-4 text-sm font-bold disabled:opacity-50';
const small = 'tap rounded-pill border border-line px-3 py-1 text-xs font-bold disabled:opacity-40';

const roleLabel = (r: string) => t(`admin.role.${r}` as MessageKey);
const staffRoles = (u: PublicUserView) => u.roles.filter((r) => r !== 'shopper');

function RoleBoxes({
  value,
  onChange,
  lockAdmin,
}: {
  value: string[];
  onChange: (roles: string[]) => void;
  lockAdmin?: boolean;
}) {
  return (
    <div className="flex flex-wrap gap-3">
      {STAFF_ROLES.map((r) => (
        <label key={r} className="flex items-center gap-1 text-sm">
          <input
            type="checkbox"
            checked={value.includes(r)}
            disabled={lockAdmin && r === 'admin'}
            onChange={(e) =>
              onChange(e.target.checked ? [...value, r] : value.filter((x) => x !== r))
            }
          />
          {roleLabel(r)}
        </label>
      ))}
    </div>
  );
}

/** Staff accounts and their roles (ADM-2): invite by phone, change roles, remove access. */
export default function StaffPage() {
  const me = useSessionStore((s) => s.user);
  const list = useList(fetchStaff, []);
  const [invite, setInvite] = useState({ phone: '', name: '', roles: [] as string[] });
  const [editing, setEditing] = useState<{ id: string; roles: string[] } | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (work: () => Promise<string>) => {
    setBusy(true);
    setNotice(null);
    try {
      setNotice({ kind: 'ok', text: await work() });
      setEditing(null);
      list.reload();
    } catch (err) {
      setNotice({
        kind: 'error',
        text: t('admin.staff.failed', { reason: err instanceof ApiError ? err.body.message : '' }),
      });
    } finally {
      setBusy(false);
    }
  };

  const columns: Column<PublicUserView>[] = [
    {
      key: 'member',
      header: t('admin.staff.member'),
      render: (u) => (
        <span>
          <span className="font-semibold">{u.name ?? '—'}</span>
          {u.id === me?.id && (
            <span className="ml-1 text-xs text-muted">({t('admin.staff.you')})</span>
          )}
          <span className="block text-xs text-muted">{u.phone ?? ''}</span>
        </span>
      ),
    },
    {
      key: 'roles',
      header: t('admin.staff.roles'),
      render: (u) =>
        editing?.id === u.id ? (
          <RoleBoxes
            value={editing.roles}
            onChange={(roles) => setEditing({ id: u.id, roles })}
            lockAdmin={u.id === me?.id}
          />
        ) : (
          <span className="flex flex-wrap gap-1">
            {staffRoles(u).map((r) => (
              <span key={r} className="rounded-pill bg-sand px-2 py-0.5 text-xs font-semibold">
                {roleLabel(r)}
              </span>
            ))}
          </span>
        ),
    },
  ];

  return (
    <section>
      <h1 className="text-xl font-extrabold">{t('admin.staff.title')}</h1>
      <p className="mt-1 text-sm text-muted">{t('admin.staff.hint')}</p>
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
      <form
        className="mt-4 grid gap-3 rounded-card border border-line bg-white p-4 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            const user = await inviteStaff({
              phone: invite.phone,
              roles: invite.roles,
              ...(invite.name.trim() ? { name: invite.name.trim() } : {}),
            });
            setInvite({ phone: '', name: '', roles: [] });
            return t('admin.staff.invited', { phone: user.phone ?? '' });
          });
        }}
      >
        <h2 className="font-bold sm:col-span-2">{t('admin.staff.invite')}</h2>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          {t('admin.staff.phone')}
          <input
            required
            inputMode="tel"
            value={invite.phone}
            onChange={(e) => setInvite({ ...invite, phone: e.target.value })}
            className={input}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          {t('admin.staff.name')}
          <input
            value={invite.name}
            onChange={(e) => setInvite({ ...invite, name: e.target.value })}
            className={input}
          />
        </label>
        <div className="sm:col-span-2">
          <span className="text-sm font-semibold">{t('admin.staff.roles')}</span>
          <div className="mt-1">
            <RoleBoxes value={invite.roles} onChange={(roles) => setInvite({ ...invite, roles })} />
          </div>
        </div>
        <div className="sm:col-span-2">
          <button
            type="submit"
            disabled={busy || invite.roles.length === 0}
            className={`${button} bg-coral text-white`}
          >
            {t('admin.staff.send')}
          </button>
        </div>
      </form>

      <div className="mt-6">
        <DataTable
          columns={columns}
          rows={list.rows}
          rowKey={(u) => u.id}
          state={list.state}
          emptyHint={t('admin.staff.empty')}
          actions={(u) =>
            editing?.id === u.id ? (
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await updateStaffRoles(u.id, editing.roles);
                      return t('admin.staff.rolesSaved');
                    })
                  }
                  className={`${small} border-coral text-coral`}
                >
                  {t('admin.inventory.save')}
                </button>
                <button type="button" onClick={() => setEditing(null)} className={small}>
                  {t('admin.inventory.cancel')}
                </button>
              </div>
            ) : (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setEditing({ id: u.id, roles: staffRoles(u) })}
                  className={small}
                >
                  {t('admin.staff.editRoles')}
                </button>
                {u.id !== me?.id && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        await updateStaffRoles(u.id, []);
                        return t('admin.staff.rolesSaved');
                      })
                    }
                    className={small}
                  >
                    {t('admin.staff.removeAccess')}
                  </button>
                )}
              </div>
            )
          }
        />
      </div>
    </section>
  );
}
