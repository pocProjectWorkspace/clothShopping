import { expect, test } from '@playwright/test';

test('home shows deals and the bottom navigation', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Deals for you' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Home' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Kurtis' })).toBeVisible();
});

test('product page prices in INR and adds to the bag', async ({ page }) => {
  await page.goto('/p/mustard-embroidered-cotton-kurta-set');
  await expect(
    page.getByRole('heading', { name: 'Mustard embroidered cotton kurta set with dupatta' }),
  ).toBeVisible();
  await expect(page.getByText('₹349', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('65% off').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Share' })).toBeVisible();
  // The marketplace-era button with a referral amount must not come back (T1.1).
  await expect(page.getByRole('button', { name: /&\s*earn/i })).toHaveCount(0);

  await page.getByRole('radio', { name: 'M', exact: true }).check();
  await page.getByRole('button', { name: 'Add to bag' }).click();
  await expect(page.getByRole('link', { name: /Bag, 1 item/ })).toBeVisible();
});

test('bag prices on the shared rules with the SAVE50 coupon', async ({ page }) => {
  await page.goto('/p/mustard-embroidered-cotton-kurta-set');
  await page.getByRole('radio', { name: 'M', exact: true }).check();
  await page.getByRole('button', { name: 'Add to bag' }).click();
  await page.goto('/p/lavender-linen-co-ord-set');
  await page.getByRole('radio', { name: 'S', exact: true }).check();
  await page.getByRole('button', { name: 'Add to bag' }).click();

  await page.goto('/bag');
  await expect(page.getByRole('heading', { name: 'My bag' })).toBeVisible();
  await expect(page.getByText('2 items')).toBeVisible();
  await page.getByRole('button', { name: 'Apply a coupon' }).click();
  await page.getByPlaceholder('Coupon code').fill('SAVE50');
  await page.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(page.getByText('SAVE50 applied · ₹50 off')).toBeVisible();
  await expect(page.getByTestId('order-total')).toHaveText('₹748');
  await expect(page.getByText('You save ₹1,550')).toBeVisible();
});

test('empty bag shows an empty state with a next step', async ({ page }) => {
  await page.goto('/bag');
  await expect(page.getByText('Your bag is empty.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Start browsing' })).toBeVisible();
});

test('category page lists products from the API with a result count', async ({ page }) => {
  await page.goto('/c/kurtis');
  await expect(page.getByRole('heading', { name: 'Kurtis' })).toBeVisible();
  await expect(page.getByText(/\d+ styles/)).toBeVisible();
  await expect(
    page.getByRole('link', { name: /Mustard embroidered cotton kurta set/ }).first(),
  ).toBeVisible();
});

test('search finds kurtis for "kurta" through the search index', async ({ page }) => {
  await page.goto('/search?q=kurta');
  await expect(page.getByText('Results for “kurta”')).toBeVisible();
  await expect(
    page.getByRole('link', { name: /Indigo block print straight kurti/ }).first(),
  ).toBeVisible();
});
