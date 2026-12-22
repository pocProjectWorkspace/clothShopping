import { expect, test } from '@playwright/test';

import { placeCodOrder } from './checkout-steps';
import { market, rules } from './market';

const apiUrl = process.env['API_URL'] ?? 'http://localhost:4000';
const orderNumber = new RegExp(`${market}-\\d{7}`);

test('orders are listed, opened with a timeline, and cancelled before dispatch', async ({
  page,
  request,
}) => {
  const orderId = await placeCodOrder(page, request);

  await page.goto('/orders');
  const card = page.getByRole('link', { name: /View order/ }).first();
  await expect(card).toContainText(orderNumber);
  await expect(card.getByTestId('order-status')).toHaveText('Placed');
  await card.click();
  await expect(page).toHaveURL(new RegExp(`/orders/${orderId}$`));

  const timeline = page.getByRole('list', { name: 'Order progress' });
  await expect(timeline.getByRole('listitem')).toHaveText([
    'Placed',
    'Packed',
    'Shipped',
    'Delivered',
  ]);
  await expect(timeline.locator('[aria-current="step"]')).toHaveText('Placed');
  await expect(page.getByText('Cash on delivery')).toBeVisible();

  await page.getByRole('button', { name: 'Cancel order' }).click();
  await page.getByRole('button', { name: 'Yes, cancel it' }).click();
  await expect(page.getByRole('main').getByTestId('order-status')).toHaveText('Cancelled');
  await expect(timeline.locator('[aria-current="step"]')).toHaveText('Cancelled');
  await expect(page.getByRole('button', { name: 'Cancel order' })).toHaveCount(0);
  // Cash orders owe nothing back.
  await expect(page.getByRole('heading', { name: 'Refunds' })).toHaveCount(0);
});

test('a delivered order can be returned from the order page', async ({ page, request }) => {
  const orderId = await placeCodOrder(page, request);
  // The fake courier delivers it (dev-only route, COURIER_MODE=fake).
  const delivered = await request.post(`${apiUrl}/v1/dev/orders/${orderId}/deliver`, {
    headers: { 'X-Market': rules.code },
  });
  expect(delivered.ok()).toBeTruthy();

  await page.goto(`/orders/${orderId}`);
  await expect(page.getByRole('main').getByTestId('order-status')).toHaveText('Delivered');
  await expect(page.getByText(/Shipped with fake, tracking number FAKE/)).toBeVisible();
  await expect(page.getByText(/Returns open until/)).toBeVisible();
  await page.getByRole('link', { name: 'Return or exchange' }).click();
  await expect(page).toHaveURL(new RegExp(`/orders/${orderId}/return$`));

  // Nothing chosen yet: the form says so instead of sending.
  await page.getByRole('button', { name: 'Request Return' }).click();
  await expect(page.getByRole('main').getByRole('alert')).toHaveText('Choose at least one item.');

  await page.getByRole('checkbox').first().check();
  await page.getByLabel('Why?').selectOption('changed_mind');
  await page.getByLabel(/Anything else/).fill('Too long for me.');
  await page.getByRole('button', { name: 'Request Return' }).click();

  await expect(page).toHaveURL(new RegExp(`/orders/${orderId}$`));
  await expect(page.getByRole('main').getByTestId('order-status')).toHaveText('Return in progress');
  await expect(page.getByRole('main').getByTestId('return-line')).toContainText(
    'Return · Requested',
  );
  await expect(page.getByRole('link', { name: 'Return or exchange' })).toHaveCount(0);
});
