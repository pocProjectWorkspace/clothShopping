import type { INestApplication } from '@nestjs/common';
import { demoProducts } from '@kapda/catalog';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { base32Decode, totp } from '../src/auth/totp';
import { FakeSmsProvider } from '../src/sms/fake-sms.provider';
import { UsersRepository } from '../src/users/users.repository';
import { createTestApp } from './app';

const phone = (n: number) => `+9199400${String(n).padStart(5, '0')}`;
let ipCounter = 0;
const freshIp = () => `10.6.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;

describe('media pipeline (T2.7)', () => {
  let app: INestApplication;
  let sms: FakeSmsProvider;
  let users: UsersRepository;
  beforeAll(async () => {
    app = await createTestApp();
    sms = app.get(FakeSmsProvider);
    users = app.get(UsersRepository);
  });
  afterAll(() => app.close());

  const api = () => request(app.getHttpServer());
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

  async function signIn(to: string) {
    await api()
      .post('/v1/auth/otp')
      .set('X-Forwarded-For', freshIp())
      .send({ phone: to })
      .expect(200);
    const code = [...sms.sent]
      .reverse()
      .find((m) => m.to === to)!
      .body.match(/\b(\d{6})\b/)![1];
    const res = await api()
      .post('/v1/auth/verify')
      .set('X-Forwarded-For', freshIp())
      .send({ phone: to, code, client: 'mobile' })
      .expect(200);
    return res.body as { accessToken: string; user: { id: string } };
  }

  async function staffSession(to: string, role: 'catalogue' | 'admin') {
    const s = await signIn(to);
    await users.grantRole(s.user.id, role);
    const enrol = await api().post('/v1/auth/totp/enrol').set(bearer(s.accessToken)).expect(200);
    const secret = base32Decode(enrol.body.secret);
    await api()
      .post('/v1/auth/totp/confirm')
      .set(bearer(s.accessToken))
      .send({ code: totp(secret) })
      .expect(204);
    const up = await api()
      .post('/v1/auth/totp/verify')
      .set(bearer(s.accessToken))
      .send({ code: totp(secret) })
      .expect(200);
    return bearer(up.body.accessToken as string);
  }

  /** Uploads through the presigned URL the API handed out (the local adapter points back at the API). */
  async function upload(h: Record<string, string>, bytes: Buffer, contentType = 'image/png') {
    const presign = await api()
      .post('/v1/admin/media/uploads')
      .set(h)
      .send({ filename: 'photo.png', contentType, sizeBytes: bytes.length })
      .expect(201);
    expect(presign.body).toMatchObject({ key: expect.stringMatching(/^uploads\//), method: 'PUT' });
    const url = new URL(presign.body.url);
    await api()
      .put(url.pathname + url.search)
      .set('Content-Type', contentType)
      .send(bytes)
      .expect(204);
    return presign.body.key as string;
  }

  it('lets catalogue staff upload an image and attach it resized to AVIF and WebP at 320, 640 and 1080', async () => {
    const h = await staffSession(phone(1), 'catalogue');
    const png = await sharp({
      create: { width: 1200, height: 1600, channels: 3, background: '#d9381e' },
    })
      .png()
      .toBuffer();
    const key = await upload(h, png);
    const product = demoProducts[2]!;
    const detail = await api().get(`/v1/products/${product.slug}`).expect(200);

    const attached = await api()
      .post(`/v1/admin/products/${detail.body.id}/media`)
      .set(h)
      .send({ key, alt: 'Model wearing the kurta' })
      .expect(201);
    expect(attached.body).toMatchObject({
      alt: 'Model wearing the kurta',
      width: 1200,
      height: 1600,
    });
    const sources = attached.body.sources as { format: string; width: number; src: string }[];
    expect(sources.map((s) => `${s.format}:${s.width}`).sort()).toEqual(
      ['avif:1080', 'avif:320', 'avif:640', 'webp:1080', 'webp:320', 'webp:640'].sort(),
    );

    const after = await api().get(`/v1/products/${product.slug}`).expect(200);
    const media = after.body.media.at(-1);
    expect(media.alt).toBe('Model wearing the kurta');
    expect(media.src).toBe(sources.find((s) => s.format === 'webp' && s.width === 1080)!.src);
    expect(media.sources).toHaveLength(6);

    const small = sources.find((s) => s.format === 'avif' && s.width === 320)!;
    const res = await api().get(new URL(small.src).pathname).expect(200);
    expect(res.headers['content-type']).toBe('image/avif');
    expect(res.headers['cache-control']).toMatch(/immutable/);
    const meta = await sharp(res.body as Buffer).metadata();
    expect(meta.width).toBe(320);
    expect(meta.height).toBe(427);
  });

  it('refuses shoppers, bad content types, oversize files and keys that were never uploaded', async () => {
    const shopper = await signIn(phone(2));
    await api()
      .post('/v1/admin/media/uploads')
      .set(bearer(shopper.accessToken))
      .send({ filename: 'x.png', contentType: 'image/png', sizeBytes: 10 })
      .expect(403);
    const h = await staffSession(phone(3), 'catalogue');
    await api()
      .post('/v1/admin/media/uploads')
      .set(h)
      .send({ filename: 'x.svg', contentType: 'image/svg+xml', sizeBytes: 10 })
      .expect(400);
    await api()
      .post('/v1/admin/media/uploads')
      .set(h)
      .send({ filename: 'x.png', contentType: 'image/png', sizeBytes: 50 * 1024 * 1024 })
      .expect(400);
    const detail = await api().get(`/v1/products/${demoProducts[3]!.slug}`).expect(200);
    await api()
      .post(`/v1/admin/products/${detail.body.id}/media`)
      .set(h)
      .send({ key: 'uploads/00000000-0000-4000-8000-000000000000.png', alt: 'x' })
      .expect(404);
    await api()
      .post(`/v1/admin/products/${detail.body.id}/media`)
      .set(h)
      .send({ key: '../../etc/passwd', alt: 'x' })
      .expect(400);
  });

  it('rejects an upload with a bad or expired token', async () => {
    await api()
      .put('/v1/media/local/uploads/forged.png?token=nope&exp=9999999999')
      .set('Content-Type', 'image/png')
      .send(Buffer.from('x'))
      .expect(401);
  });
});
