import { uuidv7 } from '../db/uuid';

export const DERIVATIVE_WIDTHS = [320, 640, 1080] as const;
export const DERIVATIVE_FORMATS = ['avif', 'webp'] as const;
export type DerivativeFormat = (typeof DERIVATIVE_FORMATS)[number];

export const UPLOAD_CONTENT_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

/** A fresh key under uploads/. The filename is ignored: the extension comes from the content type. */
export function uploadKeyFor(_filename: string, contentType: string): string {
  const ext = UPLOAD_CONTENT_TYPES[contentType];
  if (!ext) throw new Error(`Unsupported content type ${contentType}`);
  return `uploads/${uuidv7()}.${ext}`;
}

export function derivativeKey(
  productId: string,
  mediaId: string,
  width: number,
  format: DerivativeFormat,
): string {
  return `media/${productId}/${mediaId}/${width}.${format}`;
}

/** Keys are relative paths made of safe segments; never absolute, never with `..`. */
export function isSafeKey(key: string): boolean {
  return (
    /^[a-z0-9][a-z0-9/_.-]{0,200}$/i.test(key) &&
    !key.split('/').some((s) => s === '' || s === '.' || s === '..')
  );
}
