import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';

import { isSafeKey } from '../media/media-keys';

export interface StoredDocument {
  body: Buffer;
  contentType: string;
}

/**
 * Private files (invoices, credit notes, labels). Never public: the API streams them to the
 * people allowed to see them. S3 private bucket when deployed; a local folder in development.
 */
export interface DocumentStorage {
  readonly name: string;
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<StoredDocument | null>;
}

export const DOCUMENT_STORAGE = Symbol('DocumentStorage');

export class LocalDocumentStorage implements DocumentStorage {
  readonly name = 'local';
  private readonly root: string;

  constructor(dir: string) {
    this.root = resolve(dir);
  }

  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    const file = this.pathFor(key);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, body);
    await writeFile(`${file}.type`, contentType, 'utf8');
  }

  async get(key: string): Promise<StoredDocument | null> {
    if (!isSafeKey(key)) return null;
    try {
      const file = this.pathFor(key);
      const [body, contentType] = await Promise.all([
        readFile(file),
        readFile(`${file}.type`, 'utf8'),
      ]);
      return { body, contentType };
    } catch {
      return null;
    }
  }

  private pathFor(key: string): string {
    if (!isSafeKey(key)) throw new Error('Unsafe document key');
    const file = resolve(this.root, ...key.split('/'));
    if (!file.startsWith(this.root + sep)) throw new Error('Unsafe document key');
    return file;
  }
}

export class S3DocumentStorage implements DocumentStorage {
  readonly name = 's3';
  private readonly client: S3Client;

  constructor(
    private readonly options: { bucket: string; region: string },
    client?: S3Client,
  ) {
    this.client = client ?? new S3Client({ region: options.region });
  }

  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.options.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
        ServerSideEncryption: 'AES256',
      }),
    );
  }

  async get(key: string): Promise<StoredDocument | null> {
    try {
      const res = await this.client.send(
        new GetObjectCommand({ Bucket: this.options.bucket, Key: key }),
      );
      if (!res.Body) return null;
      return {
        body: Buffer.from(await res.Body.transformToByteArray()),
        contentType: res.ContentType ?? 'application/octet-stream',
      };
    } catch (err) {
      if ((err as { name?: string }).name === 'NoSuchKey') return null;
      throw err;
    }
  }
}
