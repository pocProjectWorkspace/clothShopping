import { expect, test } from '@playwright/test';

import { signInAsStaff } from './staff';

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
  await expect(page.getByRole('heading', { name: 'Reports' })).toBeVisible();
  await expect(page.getByTestId('report-sales-totals')).toContainText('Orders');
  await page.getByRole('radio', { name: 'Stock value' }).click();
  await expect(page.getByTestId('report-stock')).toContainText('Total');
  await page.getByRole('radio', { name: 'Refunds' }).click();
  await expect(page.getByRole('heading', { name: 'Refund reconciliation' })).toBeVisible();
  await expect(page.getByTestId('report-byStatus')).toContainText('refunded');

  await nav.getByRole('link', { name: 'Staff', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Staff', exact: true })).toBeVisible();
  await expect(page.getByRole('table')).toBeVisible();

  await nav.getByRole('link', { name: 'Audit log' }).click();
  await expect(page.getByRole('heading', { name: 'Audit log' })).toBeVisible();
  await expect(page.getByTestId('audit-count')).toContainText('entries');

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
    'Reports',
  ]);
  await nav.getByRole('link', { name: 'Inventory' }).click();
  await expect(page.getByRole('heading', { name: 'Inventory' })).toBeVisible();
  const firstRow = page.getByRole('table').getByRole('row').nth(1);
  const sku = (await firstRow.getByRole('cell').nth(1).textContent())!.trim();
  await firstRow.getByRole('button', { name: `Edit ${sku}` }).click();
  const edit = page.getByRole('form', { name: `Edit ${sku}` });
  await edit.getByLabel('Bin').fill('A-01');
  await edit.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('status')).toContainText(`Saved ${sku}.`);
  await expect(page.getByRole('table').getByRole('row').nth(1)).toContainText('A-01');

  await nav.getByRole('link', { name: 'Returns' }).click();
  await expect(page.getByRole('heading', { name: 'Returns' })).toBeVisible();
  await page.getByRole('radio', { name: 'Pickup arranged' }).click();
  await expect(page.getByRole('table').or(page.getByText('Nothing here yet.'))).toBeVisible();
});
