import type { Currency } from './types.js';

interface CurrencyStyle {
  symbol: string;
  locale: string;
  /** Always show two decimals, or only when the minor part is non-zero. */
  alwaysDecimals: boolean;
}

const styles: Record<Currency, CurrencyStyle> = {
  INR: { symbol: '₹', locale: 'en-IN', alwaysDecimals: false },
  AED: { symbol: 'AED ', locale: 'en-AE', alwaysDecimals: true },
};

/**
 * Formats an integer amount in minor units. Never uses floating point on the amount:
 * the major and minor parts are split with integer arithmetic.
 */
export function formatMoney(amount: number, currency: Currency): string {
  if (!Number.isInteger(amount)) {
    throw new TypeError(`Money must be an integer in minor units, got ${amount}`);
  }
  const style = styles[currency];
  const sign = amount < 0 ? '-' : '';
  const abs = Math.abs(amount);
  const major = Math.trunc(abs / 100);
  const minor = abs % 100;
  const majorText = new Intl.NumberFormat(style.locale, { maximumFractionDigits: 0 }).format(major);
  const minorText =
    style.alwaysDecimals || minor !== 0 ? `.${minor.toString().padStart(2, '0')}` : '';
  return `${sign}${style.symbol}${majorText}${minorText}`;
}
