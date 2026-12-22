import { describe, expect, it } from 'vitest';

import { maskPayout } from './refund-view';

describe('maskPayout', () => {
  it('keeps only the last four characters of an account number or wallet handle', () => {
    expect(
      maskPayout({
        kind: 'bank',
        accountName: 'Asha K',
        accountNumber: '001234567890',
        bankCode: 'HDFC0000123',
      }),
    ).toEqual({ kind: 'bank', accountName: 'Asha K', accountNumber: '••••7890', bankCode: null });
    expect(maskPayout({ kind: 'wallet', provider: 'paytm', handle: 'asha@paytm' })).toEqual({
      kind: 'wallet',
      provider: 'paytm',
      handle: '••••aytm',
    });
    expect(maskPayout(null)).toBeNull();
  });
});
