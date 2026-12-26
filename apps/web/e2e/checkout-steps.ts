import { expect } from '@playwright/test';
import type { APIRequestContext, Page } from '@playwright/test';

import { signInViaOtp } from './auth';
import { addressFor, product, rules, variant } from './market';

const apiUrl = process.env['API_URL'] ?? 'http://localhost:4000';

export const kurta = product('mustard-embroidered-cotton-kurta-set');

/** Local runs order the same kurta every time; keep a few in stock so checkout never sells out. */
async function keepInStock(request: APIRequestContext, sku: string, minAvailable = 5) {
  const res = await request.post(`${apiUrl}/v1/dev/stock`, {
    headers: { 'X-Market': rules.code },
    data: { sku, minAvailable },
  });
  expect(res.ok(), `top up ${sku}: ${res.status()} ${await res.text()}`).toBeTruthy();
}

/** Puts one kurta (size M) in the bag and signs in with a fresh number. */
export async function bagOneKurtaAndSignIn(page: Page, request: APIRequestContext) {
  await keepInStock(request, variant(kurta.slug, 'M').sku);
  await page.goto(`/p/${kurta.slug}`);
  await page.getByRole('radio', { name: 'M', exact: true }).check();
  await page.getByRole('button', { name: 'Add to bag' }).click();
  await expect(page.getByRole('link', { name: /Bag, 1 item/ })).toBeVisible();
  await signInViaOtp(page, request);
}

/** A first-time shopper has no saved address, so the form opens on its own. */
export async function fillFirstAddress(page: Page) {
  const a = addressFor();
  await expect(page.getByRole('heading', { name: 'Delivery address' })).toBeVisible();
  // The form follows the market's address rules: region label, whether an area is required, and
  // a postal code only where the market has one (India's PIN code; none in the UAE).
  const area = page.getByLabel(/^Area/);
  if (rules.address.areaRequired) await expect(area).toHaveAttribute('required', '');
  else await expect(area).not.toHaveAttribute('required', '');
  await expect(page.getByLabel(/PIN code|Postal code|Postcode/)).toHaveCount(a.postalCode ? 1 : 0);
  await page.getByLabel('Full name').fill(a.name);
  await page.getByLabel('House, building, street').fill(a.line1);
  if (a.area) await area.fill(a.area);
  await page.getByLabel('City').fill(a.city);
  await page.getByLabel(a.regionLabel).selectOption(a.region);
  if (a.postalCode) await page.getByLabel(a.postalLabel!).fill(a.postalCode);
  await page.getByRole('button', { name: 'Save address' }).click();
  await expect(
    page.getByText(/Delivery between \d{4}-\d{2}-\d{2} and \d{4}-\d{2}-\d{2}/),
  ).toBeVisible();
}

/** Places a cash-on-delivery order for the bag and returns its id from the success URL. */
export async function placeCodOrder(page: Page, request: APIRequestContext): Promise<string> {
  await bagOneKurtaAndSignIn(page, request);
  await page.goto('/checkout');
  await fillFirstAddress(page);
  await page.getByRole('radio', { name: 'Cash on delivery' }).check();
  await page.getByRole('button', { name: 'Place order' }).click();
  await expect(page).toHaveURL(/\/orders\/[0-9a-f-]{36}\/success$/);
  return new URL(page.url()).pathname.split('/')[2]!;
}
