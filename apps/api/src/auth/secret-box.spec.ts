import { describe, expect, it } from 'vitest';

import { openSecret, sealSecret } from './secret-box';

describe('secret box', () => {
  it('encrypts with AES-256-GCM so the same input never produces the same output, and round-trips', () => {
    const key = 'k'.repeat(32);
    const plain = Buffer.from('12345678901234567890');
    const a = sealSecret(plain, key);
    const b = sealSecret(plain, key);
    expect(a).not.toBe(b);
    expect(a).not.toContain(plain.toString('base64'));
    expect(openSecret(a, key)).toEqual(plain);
  });

  it('refuses a tampered box or the wrong key', () => {
    const key = 'k'.repeat(32);
    const box = sealSecret(Buffer.from('secret'), key);
    expect(() => openSecret(box, 'x'.repeat(32))).toThrow();
    // Flip one character in the middle of the ciphertext, which always changes the decoded bytes.
    const i = Math.floor(box.length / 2);
    const broken = box.slice(0, i) + (box[i] === 'A' ? 'B' : 'A') + box.slice(i + 1);
    expect(() => openSecret(broken, key)).toThrow();
  });
});
