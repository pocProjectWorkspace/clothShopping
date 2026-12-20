import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

/** AES-256-GCM with a random nonce. Output: base64url(nonce | ciphertext | tag). */
export function sealSecret(plain: Buffer, key: string): string {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', deriveKey(key), nonce);
  const body = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([nonce, body, cipher.getAuthTag()]).toString('base64url');
}

export function openSecret(box: string, key: string): Buffer {
  const raw = Buffer.from(box, 'base64url');
  if (raw.length < 12 + 16) throw new Error('secret box too short');
  const nonce = raw.subarray(0, 12);
  const tag = raw.subarray(raw.length - 16);
  const body = raw.subarray(12, raw.length - 16);
  const decipher = createDecipheriv('aes-256-gcm', deriveKey(key), nonce);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(body), decipher.final()]);
}

function deriveKey(key: string): Buffer {
  return createHash('sha256').update(key).digest();
}
