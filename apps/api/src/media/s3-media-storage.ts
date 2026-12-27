import {
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

import type { MediaStorage, PresignedUpload, StoredObject } from './media-storage';

export interface S3MediaStorageOptions {
  bucket: string;
  region: string;
  /** CloudFront distribution in front of the bucket, e.g. https://cdn.kapda.in */
  cdnUrl: string;
}

/** Production adapter: presigned PUTs straight to S3, delivery through CloudFront. */
export class S3MediaStorage implements MediaStorage {
  readonly name = 's3';
  private readonly client: S3Client;

  constructor(
    private readonly options: S3MediaStorageOptions,
    client?: S3Client,
  ) {
    this.client = client ?? new S3Client({ region: options.region });
  }

  async presignUpload(
    key: string,
    contentType: string,
    expiresInSeconds: number,
  ): Promise<PresignedUpload> {
    const command = new PutObjectCommand({
      Bucket: this.options.bucket,
      Key: key,
      ContentType: contentType,
    });
    const url = await getSignedUrl(this.client, command, { expiresIn: expiresInSeconds });
    return { url, method: 'PUT', headers: { 'Content-Type': contentType }, expiresInSeconds };
  }

  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.options.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
        CacheControl: 'public, max-age=31536000, immutable',
      }),
    );
  }

  async get(key: string): Promise<StoredObject | null> {
    try {
      const res = await this.client.send(
        new GetObjectCommand({ Bucket: this.options.bucket, Key: key }),
      );
      if (!res.Body) return null;
      const body = Buffer.from(await res.Body.transformToByteArray());
      return { body, contentType: res.ContentType ?? 'application/octet-stream' };
    } catch (err) {
      if ((err as { name?: string }).name === 'NoSuchKey') return null;
      throw err;
    }
  }

  async exists(key: string): Promise<boolean> {
    try {
      await this.client.send(new HeadObjectCommand({ Bucket: this.options.bucket, Key: key }));
      return true;
    } catch (err) {
      const name = (err as { name?: string }).name;
      if (name === 'NotFound' || name === 'NoSuchKey') return false;
      throw err;
    }
  }

  publicUrl(key: string): string {
    return `${this.options.cdnUrl.replace(/\/$/, '')}/${key}`;
  }
}
