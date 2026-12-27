import { cmToInches, demoCategories, discountPercent, markets } from '@kapda/catalog';
import { expect, test } from '@playwright/test';

import { coupon, expectedTotals, market, money, product, rules, variant } from './market';

const kurta = product('mustard-embroidered-cotton-kurta-set');
const coord = product('lavender-linen-co-ord-set');

test('home shows deals and the bottom navigation', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Deals for you' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Home' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Kurtis' })).toBeVisible();
});

test('product page prices in the market currency and adds to the bag', async ({ page }) => {
  const m = variant(kurta.slug, 'M');
  await page.goto(`/p/${kurta.slug}`);
  await expect(page.getByRole('heading', { name: kurta.title })).toBeVisible();
  await expect(page.getByText(money(m.amount), { exact: true }).first()).toBeVisible();
  await expect(page.getByText(`${discountPercent(m.amount, m.mrp)}% off`).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Share' })).toBeVisible();
  // The marketplace-era button with a referral amount must not come back (T1.1).
  await expect(page.getByRole('button', { name: /&\s*earn/i })).toHaveCount(0);

  // The size chart is stored in centimetres and can be read in inches (T6.2).
  const chart = demoCategories.find((c) => c.id === kurta.categoryId)!.sizeChart!;
  const first = chart.rows[0]!.values[0]!;
  await page.getByRole('button', { name: 'Size chart' }).click();
  const table = page.getByRole('table');
  await expect(table.getByRole('cell', { name: String(first), exact: true }).first()).toBeVisible();
  await page.getByRole('radio', { name: 'inches' }).click();
  await expect(
    table.getByRole('cell', { name: String(cmToInches(first)), exact: true }).first(),
  ).toBeVisible();

  await page.getByRole('radio', { name: 'M', exact: true }).check();
  await page.getByRole('button', { name: 'Add to bag' }).click();
  await expect(page.getByRole('link', { name: /Bag, 1 item/ })).toBeVisible();
});

test('bag prices on the server with the market coupon', async ({ page }) => {
  await page.goto(`/p/${kurta.slug}`);
  await page.getByRole('radio', { name: 'M', exact: true }).check();
  await page.getByRole('button', { name: 'Add to bag' }).click();
  await page.goto(`/p/${coord.slug}`);
  await page.getByRole('radio', { name: 'S', exact: true }).check();
  await page.getByRole('button', { name: 'Add to bag' }).click();

  // Two kurtas and one co-ord clear the coupon's minimum order in both markets.
  const totals = expectedTotals([
    { slug: kurta.slug, size: 'M', quantity: 2 },
    { slug: coord.slug, size: 'S' },
  ]);
  await page.goto('/bag');
  await expect(page.getByRole('heading', { name: 'My bag' })).toBeVisible();
  await expect(page.getByText('2 items')).toBeVisible();
  await page
    .getByRole('group', { name: `Quantity, ${kurta.title}` })
    .getByRole('button', { name: 'Increase quantity' })
    .click();
  await expect(page.getByText('3 items')).toBeVisible();
  await page.getByRole('button', { name: 'Apply a coupon' }).click();
  await page.getByPlaceholder('Coupon code').fill(coupon.code);
  await page.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(
    page.getByText(`${coupon.code} applied · ${money(totals.couponDiscount)} off`),
  ).toBeVisible();
  await expect(page.getByTestId('order-total')).toHaveText(money(totals.total));
  await expect(page.getByText(`You save ${money(totals.savings)}`)).toBeVisible();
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
  await expect(page.getByRole('link', { name: new RegExp(kurta.title) }).first()).toBeVisible();
});

test('search finds kurtis for "kurta" through the search index', async ({ page }) => {
  await page.goto('/search?q=kurta');
  await expect(page.getByText('Results for “kurta”')).toBeVisible();
  await expect(
    page.getByRole('link', { name: /Indigo block print straight kurti/ }).first(),
  ).toBeVisible();
});

test('the account page names the market and links to the other market’s site', async ({ page }) => {
  await page.goto('/account');
  const main = page.getByRole('main');
  await expect(main.getByText(`Shopping in ${rules.name} (${rules.currency})`)).toBeVisible();
  const other = Object.values(markets).find((m) => m.code !== market)!;
  const link = main.getByRole('link', { name: `Switch to ${other.name}` });
  await expect(link).toBeVisible();
  expect(await link.getAttribute('href')).toMatch(/^https?:\/\//);
});

test('every page carries the security headers', async ({ page }) => {
  const response = await page.goto('/');
  const headers = response!.headers();
  expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(headers['content-security-policy']).toContain("default-src 'self'");
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['x-frame-options']).toBe('DENY');
  expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
});
