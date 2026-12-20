import type { INestApplication } from '@nestjs/common';
import { demoProducts } from '@kapda/catalog';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { SearchIndexer } from '../src/search/search-indexer';
import { SEARCH_CLIENT, SearchIndexNames } from '../src/search/search.module';
import type { SearchClient } from '../src/search/search.module';
import { createTestApp } from './app';
import { staffSession } from './helpers';

describe('search index (T2.8a)', () => {
  let app: INestApplication;
  let client: SearchClient;
  let names: SearchIndexNames;
  beforeAll(async () => {
    // Own prefix: this suite swaps and drops indexes, which must not disturb suites reading the shared ones.
    app = await createTestApp({
      config: (base) => ({ ...base, search: { ...base.search, indexPrefix: 'kapda_test_ri' } }),
    });
    client = app.get(SEARCH_CLIENT);
    names = app.get(SearchIndexNames);
    await app.get(SearchIndexer).reindexAll();
  });
  afterAll(() => app.close());

  const api = () => request(app.getHttpServer());

  async function count(market: 'IN' | 'AE') {
    const res = await client.count({ index: names.alias(market) });
    return res.body.count;
  }

  it('indexes every live product per market, leaving out ones switched off there', async () => {
    expect(await count('IN')).toBe(24);
    expect(await count('AE')).toBe(22);
    const pink = demoProducts.find((p) => p.slug === 'pastel-pink-chiffon-saree-with-blouse')!;
    const detail = await api().get(`/v1/products/${pink.slug}`).expect(200);
    const ae = await client.exists({ index: names.alias('AE'), id: detail.body.id });
    expect(ae.body).toBe(false);
    const inn = await client.get({ index: names.alias('IN'), id: detail.body.id });
    expect(inn.body._source).toMatchObject({ slug: pink.slug, price: { currency: 'INR' } });
  });

  it(
    'serves the alias from a fresh index after a second reindex, with nothing left behind',
    { timeout: 90000 },
    async () => {
      const before = await client.indices.getAlias({ name: names.alias('IN') });
      await app.get(SearchIndexer).reindexAll();
      const after = await client.indices.getAlias({ name: names.alias('IN') });
      expect(Object.keys(after.body)).toHaveLength(1);
      expect(Object.keys(after.body)).not.toEqual(Object.keys(before.body));
      const exists = await client.indices.exists({ index: Object.keys(before.body)[0]! });
      expect(exists.body).toBe(false);
      expect(await count('IN')).toBe(24);
    },
  );

  it('re-indexes a product when staff attach media to it', async () => {
    const h = await staffSession(app, '+919940100201', 'catalogue');
    const product = demoProducts[5]!;
    const detail = await api().get(`/v1/products/${product.slug}`).expect(200);
    const png = await sharp({
      create: { width: 400, height: 500, channels: 3, background: '#123456' },
    })
      .png()
      .toBuffer();
    const presign = await api()
      .post('/v1/admin/media/uploads')
      .set(h)
      .send({ filename: 'a.png', contentType: 'image/png', sizeBytes: png.length })
      .expect(201);
    const url = new URL(presign.body.url);
    await api()
      .put(url.pathname + url.search)
      .set('Content-Type', 'image/png')
      .send(png)
      .expect(204);
    await api()
      .post(`/v1/admin/products/${detail.body.id}/media`)
      .set(h)
      .send({ key: presign.body.key, alt: 'Studio shot' })
      .expect(201);

    const doc = await client.get({ index: names.alias('IN'), id: detail.body.id });
    const after = await api().get(`/v1/products/${product.slug}`).expect(200);
    expect(after.body.media).toHaveLength(2);
    // The card still shows the first image; the document was rebuilt after the change.
    expect(doc.body._source.image.src).toBe(after.body.media[0].src);
    expect(doc.body._source.mediaCount).toBe(2);
  });
});
