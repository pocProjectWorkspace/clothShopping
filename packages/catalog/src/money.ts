import type { Currency, Money } from './types.js';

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

// ---- Money arithmetic. Amounts stay integers and never cross currencies. ----

export function money(amount: number, currency: Currency): Money {
  if (!Number.isInteger(amount)) {
    throw new TypeError(`Money must be an integer in minor units, got ${amount}`);
  }
  return { amount, currency };
}

export function zero(currency: Currency): Money {
  return { amount: 0, currency };
}

export function isMoney(value: unknown): value is Money {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return Number.isInteger(v['amount']) && (v['currency'] === 'INR' || v['currency'] === 'AED');
}

function assertSameCurrency(a: Money, b: Money): void {
  if (a.currency !== b.currency) {
    throw new TypeError(`Cannot combine ${a.currency} with ${b.currency}: currency mismatch`);
  }
}

export function addMoney(a: Money, b: Money): Money {
  assertSameCurrency(a, b);
  return money(a.amount + b.amount, a.currency);
}

export function subtractMoney(a: Money, b: Money): Money {
  assertSameCurrency(a, b);
  return money(a.amount - b.amount, a.currency);
}

export function multiplyMoney(a: Money, quantity: number): Money {
  if (!Number.isInteger(quantity)) {
    throw new RangeError(`Quantity must be an integer, got ${quantity}`);
  }
  return money(a.amount * quantity, a.currency);
}
