import { expect } from '@playwright/test';
import type { APIRequestContext, Page } from '@playwright/test';

import { signInViaOtp } from './auth';
import { addressFor, product } from './market';

export const kurta = product('mustard-embroidered-cotton-kurta-set');

/** Puts one kurta (size M) in the bag and signs in with a fresh number. */
export async function bagOneKurtaAndSignIn(page: Page, request: APIRequestContext) {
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
