export const OTP_LENGTH = 6;

export interface OtpInputResult {
  digits: string[];
  /** Index of the box that should receive focus next. */
  focus: number;
}

/**
 * Applies what arrived in box `index`: one typed digit, a whole code from auto-fill or paste
 * (spread across the boxes from `index`), or an empty value (backspace).
 */
export function applyOtpInput(
  digits: readonly string[],
  index: number,
  value: string,
): OtpInputResult {
  const next = [...digits];
  const incoming = value.replace(/\D/g, '');
  if (value === '') {
    next[index] = '';
    return { digits: next, focus: Math.max(0, index - 1) };
  }
  if (!incoming) return { digits: next, focus: index };
  let i = index;
  for (const ch of incoming) {
    if (i >= OTP_LENGTH) break;
    next[i] = ch;
    i += 1;
  }
  return { digits: next, focus: Math.min(OTP_LENGTH - 1, i) };
}

/** "+919940012345" → "+91 •••••• 45": enough to recognise the number, not enough to copy it. */
export function maskPhone(e164: string): string {
  const match = /^(\+(?:971|91|\d{1,3}))(\d+)$/.exec(e164);
  if (!match) return e164;
  const [, dial, national] = match;
  const tail = national!.slice(-2);
  return `${dial} ${'•'.repeat(Math.max(0, national!.length - 2))} ${tail}`;
}
