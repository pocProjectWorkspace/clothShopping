import { expect, test } from '@playwright/test';

import { signInViaOtp } from './auth';
import { product } from './market';

const kurta = product('mustard-embroidered-cotton-kurta-set');

test('a guest bag is merged into the account at sign-in and then lives on the server', async ({
  page,
  request,
}) => {
  await page.goto(`/p/${kurta.slug}`);
  await page.getByRole('radio', { name: 'M', exact: true }).check();
  await page.getByRole('button', { name: 'Add to bag' }).click();
  await expect(page.getByRole('link', { name: 'Bag, 1 item' })).toBeVisible();

  await signInViaOtp(page, request);
  // The header count now comes from the account cart the device bag was merged into.
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Bag, 1 item' })).toBeVisible();

  await page.goto('/bag');
  await expect(page.getByRole('link', { name: kurta.title }).first()).toBeVisible();
  await page
    .getByRole('group', { name: `Quantity, ${kurta.title}` })
    .getByRole('button', { name: 'Increase quantity' })
    .click();
  await expect(page.getByText('2 items')).toBeVisible();

  // A reload reads the cart back from the server, not from this device.
  await page.evaluate(() => window.localStorage.removeItem('kapda-bag'));
  await page.reload();
  await expect(page.getByText('2 items')).toBeVisible();

  await page.goto('/account');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Bag, 0 items' })).toBeVisible();
});
