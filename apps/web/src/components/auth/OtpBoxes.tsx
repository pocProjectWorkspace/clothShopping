'use client';

import { t } from '@kapda/catalog';
import { useEffect, useRef } from 'react';

import { OTP_LENGTH, applyOtpInput } from '@/lib/otp.logic';

/**
 * Six one-digit boxes. `autocomplete="one-time-code"` lets the browser offer the code from the
 * text message; whatever lands in one box (typed, pasted or auto-filled) is spread across them.
 */
export function OtpBoxes({
  digits,
  onChange,
  disabled = false,
}: {
  digits: string[];
  onChange: (digits: string[]) => void;
  disabled?: boolean;
}) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const pendingFocus = useRef<number | null>(null);

  useEffect(() => {
    if (pendingFocus.current === null) return;
    refs.current[pendingFocus.current]?.focus();
    pendingFocus.current = null;
  });

  useEffect(() => {
    refs.current[0]?.focus();
  }, []);

  const apply = (index: number, value: string) => {
    const result = applyOtpInput(digits, index, value);
    pendingFocus.current = result.focus;
    onChange(result.digits);
  };

  return (
    <div className="flex justify-between gap-2" role="group" aria-label={t('login.verify')}>
      {Array.from({ length: OTP_LENGTH }, (_, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="one-time-code"
          aria-label={t('login.codeLabel', { n: i + 1, total: OTP_LENGTH })}
          value={digits[i] ?? ''}
          disabled={disabled}
          onChange={(e) => apply(i, e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Backspace' && !digits[i] && i > 0) {
              e.preventDefault();
              apply(i - 1, '');
            }
          }}
          onPaste={(e) => {
            e.preventDefault();
            apply(i, e.clipboardData.getData('text'));
          }}
          onFocus={(e) => e.target.select()}
          className="tap h-14 w-12 rounded-card border border-line bg-white text-center text-xl font-extrabold text-ink focus:border-coral focus:outline-none disabled:opacity-60"
        />
      ))}
    </div>
  );
}
