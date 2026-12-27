import { legalDocument } from '@kapda/catalog';
import { expect, test } from '@playwright/test';

import { signInViaOtp } from './auth';
import { market } from './market';

test("legal pages render this market's privacy policy, terms and returns policy", async ({
  page,
}) => {
  for (const kind of ['privacy', 'terms', 'returns'] as const) {
    const doc = legalDocument(market, kind);
    await page.goto(`/legal/${kind}`);
    const main = page.getByRole('main');
    await expect(main.getByRole('heading', { level: 1, name: doc.title })).toBeVisible();
    await expect(main.getByText(doc.sections[0]!.paragraphs[0]!)).toBeVisible();
  }
  await page.goto('/legal/nonsense');
  await expect(page.getByRole('main').getByText('Page not found')).toBeVisible();
});

test.describe('cookie banner', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('asks once, remembers the answer in a cookie, and stays away after a reload', async ({
    page,
    context,
  }) => {
    await page.goto('/');
    const banner = page.getByTestId('consent-banner');
    await expect(banner).toBeVisible();
    await banner.getByRole('button', { name: 'Essential only' }).click();
    await expect(banner).toBeHidden();
    const cookie = (await context.cookies()).find((c) => c.name === 'kapda_consent');
    expect(decodeURIComponent(cookie?.value ?? '')).toMatch(/^a=0;v=\d{4}-\d{2}-\d{2}$/);
    await page.reload();
    await expect(page.getByRole('main')).toBeVisible();
    await expect(page.getByTestId('consent-banner')).toHaveCount(0);
  });
});

test('a shopper can switch marketing messages on, download their data and delete the account', async ({
  page,
  request,
}) => {
  await signInViaOtp(page, request);
  const main = page.getByRole('main');
  const marketing = main.getByRole('switch', { name: /Offers by SMS/ });
  await expect(marketing).toBeEnabled();
  await expect(marketing).not.toBeChecked();
  await marketing.check();
  await page.reload();
  await expect(page.getByRole('main').getByRole('switch', { name: /Offers by SMS/ })).toBeChecked();

  const download = page.waitForEvent('download');
  await page.getByRole('main').getByRole('button', { name: 'Download my data' }).click();
  expect((await download).suggestedFilename()).toMatch(/^kapda-data-.*\.json$/);

  await page.getByRole('main').getByRole('button', { name: 'Delete my account' }).click();
  await page.getByRole('main').getByRole('button', { name: 'Yes, delete my account' }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto('/account');
  await expect(page.getByRole('main').getByRole('link', { name: 'Sign in' })).toBeVisible();
});
