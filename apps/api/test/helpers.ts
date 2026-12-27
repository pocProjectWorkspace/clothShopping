import type { INestApplication } from '@nestjs/common';
import request from 'supertest';

import { randomUUID } from 'node:crypto';
import { base32Decode, totp } from '../src/auth/totp';
import { signFakeCourierWebhook } from '../src/courier/fake-courier.provider';
import { FakeSmsProvider } from '../src/sms/fake-sms.provider';
import { UsersRepository } from '../src/users/users.repository';
import { eq, inArray } from 'drizzle-orm';

import type { Db } from '../src/db/db.module';
import {
  purchaseOrderLines,
  stockAdjustments,
  stockAlerts,
  stockCountLines,
  stockLevels,
  stockMovements,
  stockReservations,
  variants,
} from '../src/db/schema';

/*
 * Suites run in parallel against one database, so each needs its own phone series or two
 * suites sign up the same user at once (unique violation, or one consuming the other's code).
 * Taken: 98765 identity, 98900 inventory, 99000 checkout, 99050 payments, 99060 payment-timeout, 99070 invoices, 99080 fulfilment, 99090 cancellation, 99100 orders-model, 99120 returns, 99130 refunds, 99140 notifications, 99200 coupons, 99300 cart, 99400 media, 99401 dev-otp, 99402 dev-staff, 99500 wishlist, 99600 account,
 * 99700 admin, 99720 admin-products, 99730 inventory-availability, 99740 inventory-adjustments, 99750 inventory-counts, 99760 purchase-orders, 99770 goods-receipts, 99780 inventory-alerts, 99790 inventory-reports, 99795 sales-report, 99810 warehouse-packing, 99820 courier-handover, 99830 support-orders, 99840 cms-blocks, 99850 coupons-fees, 99860 staff-audit, 99870 catalogue-sync, 99880 telemetry, 99890 load test (scripts/load), 99910 security, 99920 consents, 99930 mobile auth,
 * 99800 sessions, 99900 auth.
 */
let ipCounter = 0;
/** Suites run in their own workers, so the third octet is per process or they would share IPs. */
const processOctet = process.pid % 250;
/** A new client IP for every call, so per-IP OTP rate limits never trip across parallel suites. */
export const freshIp = (block = 7) =>
  `10.${block + Math.floor(ipCounter / 250)}.${processOctet}.${(ipCounter++ % 250) + 1}`;

/**
 * Removes variants a suite created, with everything that may point at them. Other suites' sweeps
 * and category counts can touch a variant while it exists (an alert row, a count line), so each
 * owner clears those too rather than only what it wrote itself.
 */
export async function removeVariants(db: Db, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await db.delete(stockCountLines).where(inArray(stockCountLines.variantId, ids));
  await db.delete(stockAlerts).where(inArray(stockAlerts.variantId, ids));
  await db.delete(stockAdjustments).where(inArray(stockAdjustments.variantId, ids));
  await db.delete(purchaseOrderLines).where(inArray(purchaseOrderLines.variantId, ids));
  await db.delete(stockReservations).where(inArray(stockReservations.variantId, ids));
  await db.delete(stockMovements).where(inArray(stockMovements.variantId, ids));
  await db.delete(stockLevels).where(inArray(stockLevels.variantId, ids));
  for (const id of ids) await db.delete(variants).where(eq(variants.id, id));
}

export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

export async function signIn(app: INestApplication, phone: string) {
  const api = request(app.getHttpServer());
  const sms = app.get(FakeSmsProvider);
  await api.post('/v1/auth/otp').set('X-Forwarded-For', freshIp()).send({ phone }).expect(200);
  const code = [...sms.sent]
    .reverse()
    .find((m) => m.to === phone)!
    .body.match(/\b(\d{6})\b/)![1];
  const res = await api
    .post('/v1/auth/verify')
    .set('X-Forwarded-For', freshIp())
    .send({ phone, code, client: 'mobile' })
    .expect(200);
  return res.body as { accessToken: string; user: { id: string } };
}

/** Signs in, grants a staff role, enrols TOTP and steps up; returns the Authorization header. */
export async function staffSession(
  app: INestApplication,
  phone: string,
  role: 'catalogue' | 'admin' | 'support' | 'warehouse' | 'finance',
) {
  const api = request(app.getHttpServer());
  const session = await signIn(app, phone);
  await app.get(UsersRepository).grantRole(session.user.id, role);
  const enrol = await api.post('/v1/auth/totp/enrol').set(bearer(session.accessToken)).expect(200);
  const secret = base32Decode(enrol.body.secret);
  await api
    .post('/v1/auth/totp/confirm')
    .set(bearer(session.accessToken))
    .send({ code: totp(secret) })
    .expect(204);
  const up = await api
    .post('/v1/auth/totp/verify')
    .set(bearer(session.accessToken))
    .send({ code: totp(secret) })
    .expect(200);
  return bearer(up.body.accessToken as string);
}

/** Posts a signed fake-courier scan, as the courier would. */
export async function courierScan(
  app: INestApplication,
  awb: string,
  status: string,
  at: Date = new Date(),
): Promise<void> {
  const raw = JSON.stringify({ id: `scan_${randomUUID()}`, awb, status, at: at.toISOString() });
  await request(app.getHttpServer())
    .post('/v1/webhooks/courier/fake')
    .set('Content-Type', 'application/json')
    .set('X-Fake-Signature', signFakeCourierWebhook(raw))
    .send(raw)
    .expect(200);
}

/** Packs a placed order as warehouse staff and runs the fake courier through to delivery. */
export async function deliverOrder(
  app: INestApplication,
  warehouse: Record<string, string>,
  orderId: string,
  deliveredAt: Date = new Date(),
): Promise<string> {
  const packed = await request(app.getHttpServer())
    .post(`/v1/admin/orders/${orderId}/pack`)
    .set(warehouse)
    .expect(201);
  const awb = packed.body.awb as string;
  await courierScan(app, awb, 'picked_up', new Date(deliveredAt.getTime() - 86_400_000));
  await courierScan(app, awb, 'delivered', deliveredAt);
  return awb;
}
