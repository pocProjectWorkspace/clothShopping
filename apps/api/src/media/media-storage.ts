export interface PresignedUpload {
  url: string;
  method: 'PUT';
  headers: Record<string, string>;
  expiresInSeconds: number;
}

export interface StoredObject {
  body: Buffer;
  contentType: string;
}

/**
 * Where media bytes live. S3 behind CloudFront in every deployed environment; a local folder
 * served by the API in development and tests.
 */
export interface MediaStorage {
  readonly name: string;
  presignUpload(
    key: string,
    contentType: string,
    expiresInSeconds: number,
  ): Promise<PresignedUpload>;
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<StoredObject | null>;
  /** Whether an object is stored under the key, without reading it. */
  exists(key: string): Promise<boolean>;
  /** The URL shoppers load the object from (CDN in production). */
  publicUrl(key: string): string;
}

export const MEDIA_STORAGE = Symbol('MediaStorage');
