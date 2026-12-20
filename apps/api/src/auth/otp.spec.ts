import { describe, expect, it } from 'vitest';

import { generateCode, hashCode } from './otp';

describe('otp codes', () => {
  it('generates six digits, zero padded', () => {
    for (let i = 0; i < 200; i++) expect(generateCode()).toMatch(/^[0-9]{6}$/);
  });

  it('hashes with the phone and a server secret so a code is never stored in clear', () => {
    const a = hashCode('123456', '+919876543210', 'secret');
    expect(a).not.toContain('123456');
    expect(a).toBe(hashCode('123456', '+919876543210', 'secret'));
    expect(a).not.toBe(hashCode('123456', '+919876543211', 'secret'));
    expect(a).not.toBe(hashCode('123456', '+919876543210', 'other'));
  });
});
