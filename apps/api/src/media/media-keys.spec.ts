import { describe, expect, it } from 'vitest';

import { DERIVATIVE_WIDTHS, derivativeKey, uploadKeyFor } from './media-keys';

describe('media keys', () => {
  it('builds an upload key under uploads/ with a safe extension from the content type, never the filename', () => {
    const key = uploadKeyFor('My Photo (1).JPG', 'image/jpeg');
    expect(key).toMatch(/^uploads\/[0-9a-f-]{36}\.jpg$/);
    expect(uploadKeyFor('../../etc/passwd', 'image/png')).toMatch(/^uploads\/[0-9a-f-]{36}\.png$/);
    expect(uploadKeyFor('x.gif', 'image/webp')).toMatch(/\.webp$/);
  });

  it('names derivatives by product, media id, width and format', () => {
    expect(derivativeKey('p1', 'm1', 640, 'avif')).toBe('media/p1/m1/640.avif');
    expect(DERIVATIVE_WIDTHS).toEqual([320, 640, 1080]);
  });
});
