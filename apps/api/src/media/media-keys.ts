import { uuidv7 } from '../db/uuid';

export const DERIVATIVE_WIDTHS = [320, 640, 1080] as const;
export const DERIVATIVE_FORMATS = ['avif', 'webp'] as const;
export type DerivativeFormat = (typeof DERIVATIVE_FORMATS)[number];

export const UPLOAD_CONTENT_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

/** True when the first bytes are really the declared image type, so a mislabelled file is refused. */
export function matchesImageType(contentType: string, body: Buffer): boolean {
  switch (contentType) {
    case 'image/jpeg':
      return body.length > 3 && body[0] === 0xff && body[1] === 0xd8 && body[2] === 0xff;
    case 'image/png':
      return body
        .subarray(0, 8)
        .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    case 'image/webp':
      return (
        body.subarray(0, 4).toString('ascii') === 'RIFF' &&
        body.subarray(8, 12).toString('ascii') === 'WEBP'
      );
    default:
      return false;
  }
}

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
