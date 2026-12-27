'use client';

import { t } from '@kapda/catalog';
import { OTP_LENGTH, OtpBoxes } from '@kapda/ui';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { ApiError } from '@/lib/api';
import { requestOtp, verifyOtp } from '@/lib/auth';
import { setConsent } from '@/lib/consent';
import { syncAccountCart } from '@/lib/bag';
import { market } from '@/lib/market';
import { useSessionStore } from '@/store/session';

const RESEND_SECONDS = 30;

type Step = { kind: 'phone' } | { kind: 'code'; phone: string };

/** Phone, then one-time code. The API decides validity, limits and what the code unlocks. */
export function LoginForm({ next = '/account' }: { next?: string }) {
  const router = useRouter();
  const signIn = useSessionStore((s) => s.signIn);
  const [step, setStep] = useState<Step>({ kind: 'phone' });
  const [phone, setPhone] = useState('');
  const [digits, setDigits] = useState<string[]>(Array(OTP_LENGTH).fill(''));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resendIn, setResendIn] = useState(0);
  const [marketingOptIn, setMarketingOptIn] = useState(false);

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);

  const sendCode = async (to: string) => {
    setBusy(true);
    setError(null);
    try {
      await requestOtp(to);
      setDigits(Array(OTP_LENGTH).fill(''));
      setResendIn(RESEND_SECONDS);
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
      signIn(session);
      // Recorded against the account with the policy version; a failure here must not block sign-in.
      if (marketingOptIn) await setConsent('marketing', true).catch(() => undefined);
      // Merge the device bag into the account before leaving, so navigation cannot cut it short.
      await syncAccountCart();
      router.replace(next);
    } catch (err) {
      setError(messageFor(err, 'code'));
      setDigits(Array(OTP_LENGTH).fill(''));
      setBusy(false);
    }
  };

  const onDigits = (value: string[]) => {
    setDigits(value);
    if (step.kind === 'code' && value.every((d) => d !== '') && !busy) {
      void verify(step.phone, value.join(''));
    }
  };

  if (step.kind === 'phone') {
    return (
      <form
        className="flex flex-col gap-4 px-4 pt-2"
        onSubmit={(e) => {
          e.preventDefault();
          void sendCode(phone.trim());
        }}
      >
        <p className="text-sm text-muted">{t('login.intro')}</p>
        <label className="flex flex-col gap-1 text-sm font-semibold text-ink">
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
              className="tap w-full bg-transparent text-base font-semibold text-ink focus:outline-none"
            />
          </span>
        </label>
        <label className="flex items-start gap-3 text-sm text-ink">
          <input
            type="checkbox"
            name="marketing"
            checked={marketingOptIn}
            onChange={(e) => setMarketingOptIn(e.target.checked)}
            className="mt-0.5 size-5 accent-coral"
          />
          {t('login.marketingOptIn')}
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
    );
  }

  return (
    <form
      className="flex flex-col gap-4 px-4 pt-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (digits.every((d) => d !== '')) void verify(step.phone, digits.join(''));
      }}
    >
      <p className="text-sm text-muted">
        {t('login.codeSentTo', { phone: `${market.dialCode} ${step.phone.replace(/^\+\d+/, '')}` })}
      </p>
      <OtpBoxes digits={digits} onChange={onDigits} disabled={busy} />
      {error && (
        <p role="alert" className="text-sm font-semibold text-coral">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={busy || digits.some((d) => d === '')}
        className="tap inline-flex items-center justify-center rounded-pill bg-coral font-bold text-white disabled:opacity-60"
      >
        {t('login.verify')}
      </button>
      <div className="flex items-center justify-between text-sm font-semibold">
        <button
          type="button"
          onClick={() => {
            setStep({ kind: 'phone' });
            setError(null);
          }}
          className="tap text-muted"
        >
          {t('login.changeNumber')}
        </button>
        {resendIn > 0 ? (
          <span className="text-muted" aria-live="polite">
            {t('login.resendIn', { seconds: resendIn })}
          </span>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => void sendCode(step.phone)}
            className="tap text-coral"
          >
            {t('login.resend')}
          </button>
        )}
      </div>
    </form>
  );
}

function messageFor(err: unknown, stage: 'phone' | 'code'): string {
  if (err instanceof ApiError) {
    if (err.status === 429) return t('login.tooMany');
    if (stage === 'phone' && err.status === 400) return t('login.invalidPhone');
    if (stage === 'code' && (err.status === 401 || err.status === 400)) return t('login.wrongCode');
  }
  return t('login.failed');
}
