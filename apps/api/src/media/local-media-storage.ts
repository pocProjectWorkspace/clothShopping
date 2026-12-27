import { createHmac, timingSafeEqual } from 'node:crypto';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';

import { isSafeKey } from './media-keys';
import type { MediaStorage, PresignedUpload, StoredObject } from './media-storage';

export interface LocalMediaStorageOptions {
  dir: string;
  /** Public base URL of this API, used for upload and delivery URLs. */
  apiUrl: string;
  /** Signs upload tokens. */
  secret: string;
}

/**
 * Development and test adapter: objects are files under `dir`, uploads are PUT to the API with a
 * signed token, and delivery URLs point back at the API.
 */
export class LocalMediaStorage implements MediaStorage {
  readonly name = 'local';
  private readonly root: string;

  constructor(private readonly options: LocalMediaStorageOptions) {
    this.root = resolve(options.dir);
  }

  async presignUpload(
    key: string,
    contentType: string,
    expiresInSeconds: number,
  ): Promise<PresignedUpload> {
    this.assertKey(key);
    const exp = Math.floor(Date.now() / 1000) + expiresInSeconds;
    const token = this.sign(key, exp);
    const url = `${this.options.apiUrl}/v1/media/local/${key}?token=${token}&exp=${exp}`;
    return { url, method: 'PUT', headers: { 'Content-Type': contentType }, expiresInSeconds };
  }

  verifyUploadToken(
    key: string,
    token: string,
    exp: number,
    nowSeconds: number = Math.floor(Date.now() / 1000),
  ): boolean {
    if (!Number.isFinite(exp) || exp < nowSeconds) return false;
    const expected = Buffer.from(this.sign(key, exp));
    const given = Buffer.from(token);
    return expected.length === given.length && timingSafeEqual(expected, given);
  }

  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    const file = this.pathFor(key);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, body);
    await writeFile(`${file}.type`, contentType, 'utf8');
  }

  async get(key: string): Promise<StoredObject | null> {
    if (!isSafeKey(key)) return null;
    const file = this.pathFor(key);
    try {
      const [body, contentType] = await Promise.all([
        readFile(file),
        readFile(`${file}.type`, 'utf8'),
      ]);
      return { body, contentType };
    } catch {
      return null;
    }
  }

  async exists(key: string): Promise<boolean> {
    if (!isSafeKey(key)) return false;
    try {
      await access(this.pathFor(key));
      return true;
    } catch {
      return false;
    }
  }

  publicUrl(key: string): string {
    return `${this.options.apiUrl}/v1/media/local/${key}`;
  }

  private sign(key: string, exp: number): string {
    return createHmac('sha256', this.options.secret).update(`${key}:${exp}`).digest('base64url');
  }

  private assertKey(key: string): void {
    if (!isSafeKey(key)) throw new Error(`Refusing unsafe media key "${key}"`);
  }

  private pathFor(key: string): string {
    this.assertKey(key);
    const file = resolve(this.root, key);
    if (!file.startsWith(this.root + sep))
      throw new Error(`Refusing media key outside the store "${key}"`);
    return file;
  }
}
