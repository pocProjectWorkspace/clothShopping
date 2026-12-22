import type { MarketCode } from '@kapda/catalog';

/**
 * The financial year label an invoice is numbered under. A year starting in April reads
 * `26-27` (India: 1 April 2026 to 31 March 2027); a calendar year reads `2026`.
 */
export function financialYearLabel(at: Date, startMonth: number): string {
  if (!Number.isInteger(startMonth) || startMonth < 1 || startMonth > 12) {
    throw new RangeError(`startMonth must be 1..12, got ${startMonth}`);
  }
  const year = at.getUTCFullYear();
  const month = at.getUTCMonth() + 1;
  if (startMonth === 1) return String(year);
  const startYear = month >= startMonth ? year : year - 1;
  return `${String(startYear).slice(-2)}-${String(startYear + 1).slice(-2)}`;
}

/** Credit notes run their own gapless series: the counter row is keyed `CN-26-27`. */
export function creditNoteCounterLabel(fyLabel: string): string {
  return `CN-${fyLabel}`;
}

/** `IN/CN/26-27/000001`: credit notes, sequential within the market and financial year. */
export function formatCreditNoteNumber(market: MarketCode, fyLabel: string, seq: number): string {
  return `${market}/CN/${fyLabel}/${String(seq).padStart(6, '0')}`;
}

/** `IN/26-27/000001`: sequential within the market and financial year, no gaps. */
export function formatInvoiceNumber(market: MarketCode, fyLabel: string, seq: number): string {
  return `${market}/${fyLabel}/${String(seq).padStart(6, '0')}`;
}
