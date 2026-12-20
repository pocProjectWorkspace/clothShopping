/**
 * Turns what a shopper typed into E.164 using the market's dial code, or returns null.
 * Accepts "+91 98765 43210", "0091...", "00971...", national forms with a leading 0, and
 * plain national digits. No carrier lookup: this is shape validation only.
 */
export function normalisePhone(input: string, dialCode: string): string | null {
  let digits = input.replace(/[\s().-]/g, '');
  if (!digits) return null;
  if (digits.startsWith('+')) digits = digits.slice(1);
  else if (digits.startsWith('00')) digits = digits.slice(2);
  else {
    if (digits.startsWith('0')) digits = digits.slice(1);
    digits = dialCode.replace('+', '') + digits;
  }
  if (!/^[1-9][0-9]{7,14}$/.test(digits)) return null;
  // A national part shorter than 7 digits is not a mobile number anywhere we sell.
  const national = digits.startsWith(dialCode.replace('+', ''))
    ? digits.slice(dialCode.length - 1)
    : digits;
  if (national.length < 7) return null;
  return `+${digits}`;
}
