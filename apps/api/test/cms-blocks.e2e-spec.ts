import type { INestApplication } from '@nestjs/common';
import type { CmsBlockView, HomeView } from '@kapda/catalog';
import { and, eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DRIZZLE } from '../src/db/db.module';
import type { Db } from '../src/db/db.module';
import { auditLog } from '../src/db/schema';
import { createTestApp } from './app';
import { bearer, signIn, staffSession } from './helpers';

/** Phone series 99840. Adds blocks with titles starting `E2E-CMS` and deletes them at the end. */
describe('home page content (T5.9a, ADM-1)', () => {
  let app: INestApplication;
  let db: Db;
  let catalogue: Record<string, string>;
  let support: Record<string, string>;
  let shopper: Record<string, string>;
  let productIds: string[];
  const created: string[] = [];
  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(DRIZZLE);
    catalogue = await staffSession(app, '+919984000001', 'catalogue');
    support = await staffSession(app, '+919984000002', 'support');
    shopper = bearer((await signIn(app, '+919984000003')).accessToken);
    const page = (await api().get('/v1/products').query({ pageSize: 3 }).expect(200)).body as {
      items: { id: string }[];
    };
    productIds = page.items.map((p) => p.id);
  });

  afterAll(async () => {
    for (const id of created) {
      await api()
        .delete(`/v1/admin/cms/${id}`)
        .set(catalogue)
        .catch(() => undefined);
    }
    await app.close();
  });

  it('serves the seeded hero banner to shoppers, in the market’s own words', async () => {
    const home = (await api().get('/v1/home').expect(200)).body as HomeView;
    expect(home.banners.length).toBeGreaterThanOrEqual(1);
    expect(home.banners[0]).toMatchObject({
      eyebrow: expect.any(String),
      title: expect.any(String),
      cta: expect.any(String),
      href: expect.stringMatching(/^\//),
    });
    const abroad = (await api().get('/v1/home').set('X-Market', 'AE').expect(200)).body as HomeView;
    expect(abroad.banners[0]!.title).not.toBe(home.banners[0]!.title);
  });

  it('catalogue staff add, schedule, reorder and remove blocks, each with an audit row', async () => {
    await api().get('/v1/admin/cms').set(support).expect(403);
    await api().get('/v1/admin/cms').set(shopper).expect(403);
    await api()
      .post('/v1/admin/cms')
      .set(catalogue)
      .send({ placement: 'hero', payload: { title: 'x' } })
      .expect(400);
    // Links stay on this site: a protocol-relative URL would send shoppers to another host.
    for (const href of ['//evil.example/x', '/\\evil.example', 'https://evil.example', '/a b']) {
      await api()
        .post('/v1/admin/cms')
        .set(catalogue)
        .send({ placement: 'hero', payload: { eyebrow: 'x', title: 'x', cta: 'x', href } })
        .expect(400);
    }

    const future = new Date(Date.now() + 7 * 86_400_000).toISOString();
    const scheduled = (
      await api()
        .post('/v1/admin/cms')
        .set(catalogue)
        .send({
          placement: 'hero',
          payload: { eyebrow: 'E2E-CMS next week', title: 'Later', cta: 'Wait', href: '/c/kurtis' },
          startsAt: future,
        })
        .expect(201)
    ).body as CmsBlockView;
    created.push(scheduled.id);
    expect(scheduled).toMatchObject({ placement: 'hero', startsAt: future, endsAt: null });

    const collection = (
      await api()
        .post('/v1/admin/cms')
        .set(catalogue)
        .send({
          placement: 'collection',
          payload: { title: 'E2E-CMS picks', href: '/c/kurtis', productIds },
        })
        .expect(201)
    ).body as CmsBlockView;
    created.push(collection.id);

    const home = (await api().get('/v1/home').expect(200)).body as HomeView;
    expect(home.banners.some((b) => b.eyebrow === 'E2E-CMS next week')).toBe(false);
    const live = home.collections.find((c) => c.id === collection.id);
    expect(live).toBeDefined();
    expect(live!.title).toBe('E2E-CMS picks');
    expect(live!.products.map((p) => p.id)).toEqual(productIds);
    expect(live!.products[0]).toMatchObject({
      slug: expect.any(String),
      title: expect.any(String),
    });

    const all = (await api().get('/v1/admin/cms').set(catalogue).expect(200)).body as {
      items: CmsBlockView[];
    };
    expect(all.items.some((b) => b.id === scheduled.id)).toBe(true);
    const abroad = (
      await api().get('/v1/admin/cms').set(catalogue).set('X-Market', 'AE').expect(200)
    ).body as { items: CmsBlockView[] };
    expect(abroad.items.some((b) => b.id === scheduled.id)).toBe(false);

    const updated = (
      await api()
        .patch(`/v1/admin/cms/${scheduled.id}`)
        .set(catalogue)
        .send({ startsAt: null })
        .expect(200)
    ).body as CmsBlockView;
    expect(updated.startsAt).toBeNull();
    expect(updated.live).toBe(true);
    const heroIds = all.items.filter((b) => b.placement === 'hero').map((b) => b.id);
    const reordered = (
      await api()
        .put('/v1/admin/cms/order')
        .set(catalogue)
        .send({
          placement: 'hero',
          ids: [scheduled.id, ...heroIds.filter((id) => id !== scheduled.id)],
        })
        .expect(200)
    ).body as CmsBlockView[];
    expect(reordered.find((b) => b.id === scheduled.id)!.position).toBe(0);
    const now = (await api().get('/v1/home').expect(200)).body as HomeView;
    expect(now.banners[0]!.eyebrow).toBe('E2E-CMS next week');
    await api()
      .put('/v1/admin/cms/order')
      .set(catalogue)
      .send({ placement: 'collection', ids: [scheduled.id] })
      .expect(400);

    await api()
      .patch(`/v1/admin/cms/${scheduled.id}`)
      .set(catalogue)
      .set('X-Market', 'AE')
      .send({ position: 5 })
      .expect(404);
    await api().delete(`/v1/admin/cms/${collection.id}`).set(catalogue).expect(204);
    const after = (await api().get('/v1/home').expect(200)).body as HomeView;
    expect(after.collections.some((c) => c.id === collection.id)).toBe(false);

    const audit = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.entity, 'cms_block'), eq(auditLog.entityId, collection.id)));
    expect(audit.map((a) => a.action).sort()).toEqual(['cms.create', 'cms.delete']);
  });
});
