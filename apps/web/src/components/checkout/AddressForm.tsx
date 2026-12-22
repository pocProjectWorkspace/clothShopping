'use client';

import { t } from '@kapda/catalog';
import { useState } from 'react';
import type { FormEvent } from 'react';

import { ApiError } from '@/lib/api';
import { createAddress } from '@/lib/checkout';
import type { SavedAddress } from '@/lib/checkout';
import { market } from '@/lib/market';

const rules = market.address;

const input =
  'w-full rounded-card border border-line bg-white px-3 py-3 text-sm text-ink placeholder:text-muted focus:border-ink';

/** New delivery address. The fields and labels follow the market's address rules; the API validates. */
export function AddressForm({
  defaultPhone,
  onSaved,
  onCancel,
}: {
  defaultPhone: string;
  onSaved: (address: SavedAddress) => void;
  onCancel?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const value = (name: string) => String(data.get(name) ?? '').trim();
    const body: Record<string, unknown> = {
      name: value('name'),
      phone: value('phone'),
      line1: value('line1'),
      line2: value('line2') || undefined,
      landmark: value('landmark') || undefined,
      area: value('area') || undefined,
      city: value('city'),
      region: value('region'),
      ...(rules.postalCode.required ? { postalCode: value('postalCode') } : {}),
      isDefault: true,
    };
    setBusy(true);
    setError(null);
    try {
      onSaved(await createAddress(body));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('checkout.failed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3" aria-busy={busy}>
      <Field label={t('checkout.field.name')} name="name" autoComplete="name" required />
      <Field
        label={t('checkout.field.phone')}
        name="phone"
        type="tel"
        autoComplete="tel"
        defaultValue={defaultPhone}
        required
      />
      <Field label={t('checkout.field.line1')} name="line1" autoComplete="address-line1" required />
      <Field label={t('checkout.field.line2')} name="line2" autoComplete="address-line2" />
      <Field label={t('checkout.field.landmark')} name="landmark" />
      <Field
        label={rules.areaRequired ? t('checkout.field.area') : t('checkout.field.areaOptional')}
        name="area"
        autoComplete="address-level3"
        required={rules.areaRequired}
      />
      <Field label={t('checkout.field.city')} name="city" autoComplete="address-level2" required />
      <label className="flex flex-col gap-1 text-xs font-bold text-muted">
        {rules.regionLabel}
        <select name="region" required defaultValue="" className={input}>
          <option value="" disabled>
            {t('checkout.field.regionPlaceholder')}
          </option>
          {rules.regions.map((region) => (
            <option key={region} value={region}>
              {region}
            </option>
          ))}
        </select>
      </label>
      {rules.postalCode.required && (
        <Field
          label={rules.postalCode.label}
          name="postalCode"
          inputMode="numeric"
          autoComplete="postal-code"
          pattern={rules.postalCode.pattern}
          required
        />
      )}
      {error && (
        <p role="alert" className="text-sm font-semibold text-coral">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="tap inline-flex flex-1 items-center justify-center rounded-pill border-2 border-ink bg-white font-bold text-ink"
          >
            {t('checkout.cancel')}
          </button>
        )}
        <button
          type="submit"
          disabled={busy}
          className="tap inline-flex flex-1 items-center justify-center rounded-pill bg-ink font-bold text-white disabled:opacity-60"
        >
          {t('checkout.saveAddress')}
        </button>
      </div>
    </form>
  );
}

function Field({
  label,
  name,
  ...rest
}: {
  label: string;
  name: string;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'name' | 'className'>) {
  return (
    <label className="flex flex-col gap-1 text-xs font-bold text-muted">
      {label}
      <input name={name} className={input} {...rest} />
    </label>
  );
}
