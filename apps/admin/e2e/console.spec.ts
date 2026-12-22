import { expect, test } from '@playwright/test';
import type { APIRequestContext, Page } from '@playwright/test';
import { isMarketCode } from '@kapda/catalog';

import { randomInt } from 'node:crypto';

import { base32Decode, totp } from '../../api/src/auth/totp';

const apiUrl = process.env['API_URL'] ?? 'http://localhost:4000';
const raw = process.env['NEXT_PUBLIC_MARKET'];
const market = isMarketCode(raw) ? raw : 'IN';
const headers = { 'X-Market': market };

/** A fresh, plausible national mobile number for the market, so OTP limits never bite. Parallel tests must not share one. */
function freshNationalPhone(): string {
  const tail = `${Date.now()}${randomInt(1000, 9999)}`;
  return market === 'AE' ? `50${tail.slice(-7)}` : `99${tail.slice(-8)}`;
}

/** Grants the role (dev route, fake SMS only), signs in with the fake OTP and sets up 2-step verification. */
async function signInAsStaff(page: Page, request: APIRequestContext, role: string) {
  const phone = freshNationalPhone();
  const granted = await request.post(`${apiUrl}/v1/dev/staff`, { headers, data: { phone, role } });
  expect(granted.ok(), `grant ${role}: ${granted.status()} ${await granted.text()}`).toBeTruthy();

  await page.goto('/');
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel('Mobile number').fill(phone);
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page.getByText(/Enter the 6-digit code we sent to/)).toBeVisible();
  const otp = await request.get(`${apiUrl}/v1/dev/otp?phone=${phone}`, { headers });
  const { code } = (await otp.json()) as { code: string };
  await page.getByLabel('Digit 1 of 6').fill(code);

  // First sign-in: the console asks for an authenticator app and shows the key once.
  await expect(page).toHaveURL(/\/totp$/);
  const secretText = await page.getByTestId('totp-secret').textContent();
  const secret = base32Decode((secretText ?? '').replace(/\s+/g, ''));
  await page.getByLabel('Digit 1 of 6').fill(totp(secret));
  await expect(page.getByText('Set up. Now enter the current code to continue.')).toBeVisible();
  // A code is single-use: the step-up takes the next time step's code, inside the server's window.
  await page.getByLabel('Digit 1 of 6').fill(totp(secret, Math.floor(Date.now() / 1000) + 30));
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  return phone;
}

test('an admin signs in with 2-step verification and reaches every section', async ({
  page,
  request,
}) => {
  await signInAsStaff(page, request, 'admin');
  await expect(page.getByText('Roles: admin')).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Your sections' });
  await expect(nav.getByRole('link')).toHaveCount(12);

  await nav.getByRole('link', { name: 'Warehouse queue' }).click();
  await expect(page.getByRole('heading', { name: 'Warehouse queue' })).toBeVisible();
  await expect(page.getByRole('table').or(page.getByText('Nothing here yet.'))).toBeVisible();

  await nav.getByRole('link', { name: 'Refunds' }).click();
  await expect(page.getByRole('heading', { name: 'Refunds' })).toBeVisible();
  await page.getByRole('radio', { name: 'refunded' }).click();
  await expect(page.getByRole('table').or(page.getByText('Nothing here yet.'))).toBeVisible();

  await nav.getByRole('link', { name: 'Reports' }).click();
  await expect(page.getByRole('heading', { name: 'Refund reconciliation' })).toBeVisible();
  await expect(page.getByTestId('report-byStatus')).toContainText('refunded');

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test('a warehouse member sees only the warehouse sections', async ({ page, request }) => {
  await signInAsStaff(page, request, 'warehouse');
  const nav = page.getByRole('navigation', { name: 'Your sections' });
  await expect(nav.getByRole('link')).toHaveText([
    'Dashboard',
    'Inventory',
    'Warehouse queue',
    'Returns',
  ]);
  await nav.getByRole('link', { name: 'Returns' }).click();
  await expect(page.getByRole('heading', { name: 'Returns' })).toBeVisible();
  await page.getByRole('radio', { name: 'Pickup arranged' }).click();
  await expect(page.getByRole('table').or(page.getByText('Nothing here yet.'))).toBeVisible();
});
