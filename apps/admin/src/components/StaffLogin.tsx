'use client';

import { t } from '@kapda/catalog';
import { OTP_LENGTH, OtpBoxes } from '@kapda/ui';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { ApiError } from '@/lib/api';
import { logout, requestOtp, verifyOtp } from '@/lib/auth';
import { market } from '@/lib/market';
import { isStaff } from '@/lib/nav';
import { useSessionStore } from '@/store/session';

type Step = { kind: 'phone' } | { kind: 'code'; phone: string };

/** Phone, then one-time code; a session without a staff role is ended on the spot. */
export function StaffLogin() {
  const router = useRouter();
  const signIn = useSessionStore((s) => s.signIn);
  const [step, setStep] = useState<Step>({ kind: 'phone' });
  const [phone, setPhone] = useState('');
  const [digits, setDigits] = useState<string[]>(Array(OTP_LENGTH).fill(''));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sendCode = async (to: string) => {
    setBusy(true);
    setError(null);
    try {
      await requestOtp(to);
      setDigits(Array(OTP_LENGTH).fill(''));
      setStep({ kind: 'code', phone: to });
    } catch (err) {
      setError(messageFor(err, 'phone'));
    } finally {
      setBusy(false);
    }
  };

  const verify = async (to: string, code: string) => {
    setBusy(true);
    setError(null);
    try {
      const session = await verifyOtp(to, code);
      if (!isStaff(session.user.roles)) {
        signIn(session);
        await logout();
        setError(t('admin.staffOnly'));
        setStep({ kind: 'phone' });
        return;
      }
      signIn(session);
      router.replace('/');
    } catch (err) {
      setError(messageFor(err, 'code'));
      setDigits(Array(OTP_LENGTH).fill(''));
    } finally {
      setBusy(false);
    }
  };

  const onDigits = (value: string[]) => {
    setDigits(value);
    if (step.kind === 'code' && value.every((d) => d !== '') && !busy) {
      void verify(step.phone, value.join(''));
    }
  };

  return (
    <section className="mx-auto mt-16 w-full max-w-sm rounded-card border border-line bg-white p-6 shadow-card">
      <p className="text-xl font-extrabold text-coral">{t('admin.title')}</p>
      <h1 className="mt-1 text-lg font-bold">{t('admin.signIn')}</h1>
      {step.kind === 'phone' ? (
        <form
          className="mt-4 flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void sendCode(phone.trim());
          }}
        >
          <p className="text-sm text-muted">{t('admin.signInIntro')}</p>
          <label className="flex flex-col gap-1 text-sm font-semibold">
            {t('login.phoneLabel')}
            <span className="flex items-center gap-2 rounded-card border border-line bg-white px-3">
              <span className="text-muted">{market.dialCode}</span>
              <input
                type="tel"
                name="phone"
                inputMode="tel"
                autoComplete="tel-national"
                autoFocus
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="tap w-full bg-transparent text-base font-semibold focus:outline-none"
              />
            </span>
          </label>
          {error && (
            <p role="alert" className="text-sm font-semibold text-coral">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={busy}
            className="tap inline-flex items-center justify-center rounded-pill bg-coral font-bold text-white disabled:opacity-60"
          >
            {t('login.sendCode')}
          </button>
        </form>
      ) : (
        <div className="mt-4 flex flex-col gap-4">
          <p className="text-sm text-muted">
            {t('login.codeSentTo', { phone: `${market.dialCode} ${step.phone}` })}
          </p>
          <OtpBoxes digits={digits} onChange={onDigits} disabled={busy} />
          {error && (
            <p role="alert" className="text-sm font-semibold text-coral">
              {error}
            </p>
          )}
          <button
            type="button"
            onClick={() => setStep({ kind: 'phone' })}
            className="tap text-sm font-semibold text-ink underline"
          >
            {t('login.changeNumber')}
          </button>
        </div>
      )}
    </section>
  );
}

function messageFor(err: unknown, step: 'phone' | 'code'): string {
  if (err instanceof ApiError) {
    if (err.status === 429) return t('login.tooMany');
    if (err.status === 400 && step === 'phone') return t('login.invalidPhone');
    if ((err.status === 400 || err.status === 401) && step === 'code') return t('login.wrongCode');
  }
  return t('login.failed');
}
