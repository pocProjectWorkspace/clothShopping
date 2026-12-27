import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

import { LocalMediaStorage } from './local-media-storage';

const dir = mkdtempSync(join(tmpdir(), 'kapda-media-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('LocalMediaStorage', () => {
  const storage = new LocalMediaStorage({
    dir,
    apiUrl: 'http://localhost:4000',
    secret: 's'.repeat(32),
  });

  it('stores and reads objects under the directory, refusing keys that escape it', async () => {
    await storage.put('uploads/a.png', Buffer.from('png-bytes'), 'image/png');
    const got = await storage.get('uploads/a.png');
    expect(got).toEqual({ body: Buffer.from('png-bytes'), contentType: 'image/png' });
    expect(await storage.get('uploads/missing.png')).toBeNull();
    expect(await storage.exists('uploads/a.png')).toBe(true);
    expect(await storage.exists('uploads/missing.png')).toBe(false);
    expect(await storage.exists('../escape.png')).toBe(false);
    await expect(storage.put('../escape.png', Buffer.from('x'), 'image/png')).rejects.toThrow();
  });

  it('presigns an upload to the API itself with a token that expires', async () => {
    const signed = await storage.presignUpload('uploads/b.png', 'image/png', 60);
    expect(signed.method).toBe('PUT');
    const url = new URL(signed.url);
    expect(url.pathname).toBe('/v1/media/local/uploads/b.png');
    const token = url.searchParams.get('token')!;
    const exp = Number(url.searchParams.get('exp'));
    expect(storage.verifyUploadToken('uploads/b.png', token, exp, exp - 1)).toBe(true);
    expect(storage.verifyUploadToken('uploads/c.png', token, exp, exp - 1)).toBe(false);
    expect(storage.verifyUploadToken('uploads/b.png', token, exp, exp + 1)).toBe(false);
  });

  it('serves public URLs from the API', () => {
    expect(storage.publicUrl('media/p/m/320.webp')).toBe(
      'http://localhost:4000/v1/media/local/media/p/m/320.webp',
    );
  });
});
