import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DRIZZLE } from '../src/db/db.module';
import type { Db } from '../src/db/db.module';
import { OrdersService } from '../src/orders/orders.service';
import { createTestApp } from './app';
import { signIn } from './helpers';

const phone = (n: number) => `+9199100${String(n).padStart(5, '0')}`;

describe('order model and transitions (T3.4)', () => {
  let app: INestApplication;
  let db: Db;
  let service: OrdersService;
  let userId: string;

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(DRIZZLE);
    service = app.get(OrdersService);
    userId = (await signIn(app, phone(1))).user.id;
  });
  afterAll(() => app.close());

  const address = {
    name: 'Asha',
    phone: '+919991000001',
    line1: '12 MG Road',
    city: 'Bengaluru',
    region: 'Karnataka',
    postalCode: '560001',
  };

  async function newOrder(status: 'pending_payment' | 'placed') {
    return db.transaction((tx) =>
      service.insert(
        tx,
        {
          userId,
          market: 'IN',
          currency: 'INR',
          addressSnapshot: address,
          status,
          paymentMethod: status === 'placed' ? 'cod' : 'online',
          totalMrp: 99900,
          productDiscount: 65000,
          total: 34900,
        },
        [],
        userId,
      ),
    );
  }

  it('numbers orders per market from a sequence and records the opening event', async () => {
    const a = await newOrder('placed');
    const b = await newOrder('placed');
    expect(a.number).toMatch(/^IN-\d{7}$/);
    // Other suites place orders at the same time, so the next number is only ever higher.
    expect(Number(b.number.slice(3))).toBeGreaterThan(Number(a.number.slice(3)));
    const events = await service.events(a.id);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ fromStatus: null, toStatus: 'placed', actorId: userId });
  });

  it('walks an allowed path, stamping placed_at and writing one event per step', async () => {
    const order = await newOrder('pending_payment');
    expect(order.placedAt).toBeNull();
    const placed = await service.transition(order.id, {
      to: 'placed',
      actorId: null,
      reason: 'payment verified',
    });
    expect(placed.status).toBe('placed');
    expect(placed.placedAt).not.toBeNull();
    await service.transition(order.id, { to: 'packed', actorId: userId });
    await service.transition(order.id, { to: 'shipped', actorId: userId });
    const events = await service.events(order.id);
    expect(events.map((e) => `${e.fromStatus ?? '*'}>${e.toStatus}`)).toEqual([
      '*>pending_payment',
      'pending_payment>placed',
      'placed>packed',
      'packed>shipped',
    ]);
    expect(events[1]!.reason).toBe('payment verified');
  });

  it('refuses a disallowed move with 409 and leaves the order and its events untouched', async () => {
    const order = await newOrder('placed');
    await expect(
      service.transition(order.id, { to: 'delivered', actorId: null }),
    ).rejects.toMatchObject({
      status: 409,
    });
    const after = await service.findForUser(order.id, userId);
    expect(after!.status).toBe('placed');
    expect(await service.events(order.id)).toHaveLength(1);
  });

  it('lets only one of two concurrent cancels through', async () => {
    const order = await newOrder('placed');
    const results = await Promise.allSettled([
      service.transition(order.id, { to: 'cancelled', actorId: userId }),
      service.transition(order.id, { to: 'cancelled', actorId: userId }),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await service.events(order.id)).toHaveLength(2);
  });

  it('is 404 for an unknown order', async () => {
    await expect(
      service.transition('00000000-0000-4000-8000-000000000000', { to: 'placed', actorId: null }),
    ).rejects.toMatchObject({ status: 404 });
  });
});
