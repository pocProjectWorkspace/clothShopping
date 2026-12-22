import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { signInViaOtp } from './auth';
import { addressFor, market, money, product, variant } from './market';

const kurta = product('mustard-embroidered-cotton-kurta-set');
const orderNumber = new RegExp(`Order ${market}-\\d{7}`);

async function bagOneKurtaAndSignIn(page: Page, request: Parameters<typeof signInViaOtp>[1]) {
  await page.goto(`/p/${kurta.slug}`);
  await page.getByRole('radio', { name: 'M', exact: true }).check();
  await page.getByRole('button', { name: 'Add to bag' }).click();
  await expect(page.getByRole('link', { name: /Bag, 1 item/ })).toBeVisible();
  await signInViaOtp(page, request);
}

/** A first-time shopper has no saved address, so the form opens on its own. */
async function fillFirstAddress(page: Page) {
  const a = addressFor();
  await expect(page.getByRole('heading', { name: 'Delivery address' })).toBeVisible();
  await page.getByLabel('Full name').fill(a.name);
  await page.getByLabel('House, building, street').fill(a.line1);
  if (a.area) await page.getByLabel(/^Area/).fill(a.area);
  await page.getByLabel('City').fill(a.city);
  await page.getByLabel(a.regionLabel).selectOption(a.region);
  if (a.postalCode) await page.getByLabel(a.postalLabel!).fill(a.postalCode);
  await page.getByRole('button', { name: 'Save address' }).click();
  await expect(
    page.getByText(/Delivery between \d{4}-\d{2}-\d{2} and \d{4}-\d{2}-\d{2}/),
  ).toBeVisible();
}

test('a cash-on-delivery order is placed from checkout and confirmed', async ({
  page,
  request,
}) => {
  const m = variant(kurta.slug, 'M');
  await bagOneKurtaAndSignIn(page, request);
  await page.goto('/checkout');
  await fillFirstAddress(page);

  await page.getByRole('radio', { name: 'Cash on delivery' }).check();
  await expect(page.getByRole('button', { name: 'Place order' })).toBeEnabled();
  await page.getByRole('button', { name: 'Place order' }).click();

  await expect(page).toHaveURL(/\/orders\/[0-9a-f-]{36}\/success$/);
  await expect(page.getByText('Thank you! Your order is confirmed.')).toBeVisible();
  await expect(page.getByTestId('order-number')).toHaveText(orderNumber);
  await expect(page.getByText(/Pay .* in cash when it arrives\./)).toBeVisible();
  await expect(page.getByText(money(m.amount)).first()).toBeVisible();
  // The bag is empty now: the order took its lines.
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Bag, 0 items' })).toBeVisible();
});

test('an online order is paid through the fake gateway and confirmed', async ({
  page,
  request,
}) => {
  await bagOneKurtaAndSignIn(page, request);
  await page.goto('/checkout');
  await fillFirstAddress(page);

  await page.getByRole('radio', { name: 'Pay online' }).check();
  await page.getByRole('button', { name: /^Pay / }).click();
  await expect(page).toHaveURL(/\/checkout\/pay\/[0-9a-f-]{36}$/);
  await expect(page.getByText('Test gateway')).toBeVisible();
  await page.getByRole('button', { name: /^Pay / }).click();

  await expect(page).toHaveURL(/\/orders\/[0-9a-f-]{36}\/success$/, { timeout: 30_000 });
  await expect(page.getByTestId('order-number')).toHaveText(orderNumber);
  await expect(page.getByText(/^Paid .* online\.$/)).toBeVisible();
});

test('checkout asks a guest to sign in and brings them back', async ({ page, request }) => {
  await page.goto(`/p/${kurta.slug}`);
  await page.getByRole('radio', { name: 'M', exact: true }).check();
  await page.getByRole('button', { name: 'Add to bag' }).click();
  await page.goto('/checkout');
  await page.getByRole('link', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/login\?next=(%2F|\/)checkout$/);
  await signInViaOtp(page, request, /\/checkout$/);
  await expect(page.getByRole('heading', { name: 'Delivery address' })).toBeVisible();
});
