import { createHash } from 'node:crypto';

const NAMESPACE = 'kapda-demo-catalogue';

/** Name-based (version 5 style) UUID for demo ids such as `prod-01`, so reseeding is idempotent. */
export function demoUuid(demoId: string): string {
  const hash = createHash('sha1').update(`${NAMESPACE}:${demoId}`).digest();
  hash[6] = (hash[6]! & 0x0f) | 0x50;
  hash[8] = (hash[8]! & 0x3f) | 0x80;
  const hex = hash.subarray(0, 16).toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
