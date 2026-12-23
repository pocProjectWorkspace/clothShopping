import { describe, expect, it } from 'vitest';

import { DERIVATIVE_WIDTHS, derivativeKey, uploadKeyFor, matchesImageType } from './media-keys';

describe('image magic bytes', () => {
  it('accepts a file whose first bytes match the declared type and refuses one that lies', () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16]);
    const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 ')]);
    expect(matchesImageType('image/png', png)).toBe(true);
    expect(matchesImageType('image/jpeg', jpeg)).toBe(true);
    expect(matchesImageType('image/webp', webp)).toBe(true);
    expect(matchesImageType('image/png', jpeg)).toBe(false);
    expect(matchesImageType('image/jpeg', Buffer.from('<svg></svg>'))).toBe(false);
    expect(matchesImageType('image/svg+xml', Buffer.from('<svg></svg>'))).toBe(false);
    expect(matchesImageType('image/png', Buffer.alloc(0))).toBe(false);
  });
});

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
