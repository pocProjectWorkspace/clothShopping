import { expect, test } from '@playwright/test';

import { solidPng } from './png';
import { signInAsStaff } from './staff';

const webUrl = process.env['WEB_URL'] ?? 'http://localhost:3000';

test('catalogue staff create a product with a variant, a price and an image, and it appears in the store', async ({
  page,
  context,
  request,
}) => {
  await signInAsStaff(page, request, 'catalogue');
  const stamp = Date.now().toString(36);
  const slug = `console-tunic-${stamp}`;

  await page
    .getByRole('navigation', { name: 'Your sections' })
    .getByRole('link', { name: 'Products' })
    .click();
  await expect(page.getByRole('heading', { name: 'Products' })).toBeVisible();
  await page.getByRole('link', { name: 'New product' }).click();

  const create = page.getByRole('form', { name: 'Details' });
  await create.getByLabel('Title').fill(`Console tunic ${stamp}`);
  await create.getByLabel('URL slug').fill(slug);
  await create.getByLabel('Description').fill('Made in the console by a browser test.');
  await create.getByRole('button', { name: 'Add attribute' }).click();
  await create.getByLabel('Name').fill('fabric');
  await create.getByLabel('Value').fill('cotton');
  await create.getByRole('button', { name: 'Create product' }).click();

  await expect(page).toHaveURL(/\/products\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { name: 'Edit product' })).toBeVisible();

  // Variant and its Indian price.
  const addVariant = page.getByRole('form', { name: 'Add variant' });
  await addVariant.getByLabel('SKU').fill(`CT-${stamp}-M`);
  await addVariant.getByLabel('Size').fill('M');
  await addVariant.getByLabel('Colour').fill('Indigo');
  await addVariant.getByRole('button', { name: 'Add variant' }).click();
  const row = page.getByTestId('variant-row');
  await expect(row).toHaveCount(1);
  await row.getByLabel('IN price').fill('149900');
  await row.getByLabel('IN MRP').fill('199900');
  await row.getByRole('button', { name: `Save price IN CT-${stamp}-M` }).click();
  await expect(row.getByText('₹1,499')).toBeVisible();

  // Switch India on now; the product is still a draft, so shoppers see nothing yet.
  const india = page.getByTestId('market-IN');
  await india.getByLabel('Switched on for shoppers').check();
  await india.getByRole('button', { name: 'Save IN' }).click();
  await expect(page.getByRole('region', { name: 'Markets' }).getByRole('status')).toContainText(
    'Saved.',
  );

  // Going live before there is an image is refused with a clear reason.
  const details = page.getByRole('form', { name: 'Details' });
  await details.getByLabel('Status').selectOption('live');
  await details.getByRole('button', { name: 'Save' }).click();
  await expect(details.getByRole('status')).toContainText('image');

  // Upload two images and put the second first.
  await page.getByLabel('Describe the image').fill('Front view');
  await page.getByLabel('Upload image').setInputFiles({
    name: 'front.png',
    mimeType: 'image/png',
    buffer: solidPng(400, 500, [43, 93, 138]),
  });
  await expect(page.getByTestId('product-image')).toHaveCount(1);
  await page.getByLabel('Describe the image').fill('Back view');
  await page.getByLabel('Upload image').setInputFiles({
    name: 'back.png',
    mimeType: 'image/png',
    buffer: solidPng(400, 500, [217, 56, 30]),
  });
  await expect(page.getByTestId('product-image')).toHaveCount(2);
  await page.getByRole('button', { name: 'Move earlier 2' }).click();
  await expect(page.getByTestId('product-image').first()).toContainText('Back view');

  // Now it can go live.
  await details.getByLabel('Status').selectOption('live');
  await details.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('link', { name: 'View in store' })).toBeVisible();

  // The shopper site shows it. A second tab keeps the console's in-memory session: navigating the
  // console tab away and back would reload it unless the browser happened to use its page cache.
  const shop = await context.newPage();
  await shop.goto(`${webUrl}/p/${slug}`);
  await expect(shop.getByRole('heading', { name: `Console tunic ${stamp}` })).toBeVisible();
  await expect(shop.getByRole('main').getByText('₹1,499').first()).toBeVisible();
  await shop.close();

  // Tidy up: archive so the seeded counts other suites rely on stay put.
  await details.getByLabel('Status').selectOption('archived');
  await details.getByRole('button', { name: 'Save' }).click();
  await expect(details.getByRole('status')).toContainText('Saved.');
});
