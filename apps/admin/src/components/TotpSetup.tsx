'use client';

import { t } from '@kapda/catalog';
import { OTP_LENGTH, OtpBoxes } from '@kapda/ui';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { ApiError } from '@/lib/api';
import { logout, totp, useSession } from '@/lib/auth';
import { useSessionStore } from '@/store/session';

type Phase =
  | { kind: 'loading' }
  | { kind: 'enrol'; secret: string; otpauthUrl: string }
  | { kind: 'verify'; justConfirmed: boolean };

/**
 * Sets up or checks the authenticator app. Enrolment shows the key once, confirms the first
 * code, then asks for the current code to step the session up; later sign-ins only verify.
 */
export function TotpSetup() {
  const router = useRouter();
  const session = useSession();
  const staffState = useSessionStore((s) => s.staffState);
  const setStaffState = useSessionStore((s) => s.setStaffState);
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  const [digits, setDigits] = useState<string[]>(Array(OTP_LENGTH).fill(''));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (session.status === 'guest') router.replace('/login');
  }, [session.status, router]);

  useEffect(() => {
    if (session.status !== 'signed_in' || phase.kind !== 'loading') return;
    if (staffState === 'enrol') {
      totp
        .enrol()
        .then((r) => setPhase({ kind: 'enrol', secret: r.secret, otpauthUrl: r.otpauthUrl }))
        .catch((err: unknown) => {
          // Already set up (403): the app is enrolled, so only a code is needed.
          if (err instanceof ApiError && err.status === 403) {
            setPhase({ kind: 'verify', justConfirmed: false });
          } else setError(t('admin.error'));
        });
    } else if (staffState === 'verify') {
      setPhase({ kind: 'verify', justConfirmed: false });
    } else {
      router.replace('/');
    }
  }, [session.status, staffState, phase.kind, router]);

  const submit = async (code: string) => {
    setBusy(true);
    setError(null);
    try {
      if (phase.kind === 'enrol') {
        await totp.confirm(code);
        setPhase({ kind: 'verify', justConfirmed: true });
      } else if (phase.kind === 'verify') {
        const upgraded = await totp.verify(code);
        useSessionStore.getState().signIn(upgraded);
        setStaffState('ok');
        router.replace('/');
        return;
      }
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 429
          ? t('admin.totp.tooMany')
          : t('admin.totp.wrong'),
      );
    } finally {
      setDigits(Array(OTP_LENGTH).fill(''));
      setBusy(false);
    }
  };

  const onDigits = (value: string[]) => {
    setDigits(value);
    if (value.every((d) => d !== '') && !busy) void submit(value.join(''));
  };

  return (
    <section className="mx-auto mt-16 w-full max-w-sm rounded-card border border-line bg-white p-6 shadow-card">
      <p className="text-xl font-extrabold text-coral">{t('admin.title')}</p>
      <h1 className="mt-1 text-lg font-bold">{t('admin.totp.title')}</h1>
      {phase.kind === 'loading' && <p className="mt-4 text-sm text-muted">{t('admin.loading')}</p>}
      {phase.kind === 'enrol' && (
        <div className="mt-4 flex flex-col gap-3">
          <p className="text-sm text-muted">{t('admin.totp.enrolIntro')}</p>
          <p className="text-xs font-semibold text-muted">{t('admin.totp.key')}</p>
          <code
            data-testid="totp-secret"
            className="rounded-card bg-cream px-3 py-2 text-base font-bold tracking-widest break-all"
          >
            {phase.secret.match(/.{1,4}/g)?.join(' ')}
          </code>
          <a href={phase.otpauthUrl} className="text-sm font-semibold text-coral underline">
            {t('admin.totp.openInApp')}
          </a>
        </div>
      )}
      {phase.kind === 'verify' && (
        <p className="mt-4 text-sm text-muted">
          {phase.justConfirmed ? t('admin.totp.confirmed') : t('admin.totp.verifyIntro')}
        </p>
      )}
      {phase.kind !== 'loading' && (
        <div className="mt-4">
          <OtpBoxes digits={digits} onChange={onDigits} disabled={busy} />
        </div>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm font-semibold text-coral">
          {error}
        </p>
      )}
      <button
        type="button"
        onClick={() => void logout().then(() => router.replace('/login'))}
        className="tap mt-4 text-sm font-semibold text-ink underline"
      >
        {t('admin.signOut')}
      </button>
    </section>
  );
}
