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
