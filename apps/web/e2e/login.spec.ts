import { expect, test } from '@playwright/test';

import { maskPhone } from '../src/lib/otp.logic';
import { freshNationalPhone, rules } from './market';

const apiUrl = process.env['API_URL'] ?? 'http://localhost:4000';

test('signs in with a one-time code from the fake SMS adapter and signs out again', async ({
  page,
  request,
}) => {
  const phone = freshNationalPhone();

  await page.goto('/account');
  await page.getByRole('link', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByText(rules.dialCode, { exact: true })).toBeVisible();
  await page.getByLabel('Mobile number').fill(phone);
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page.getByText(/Enter the 6-digit code we sent to/)).toBeVisible();

  // The API records the text instead of sending it; this dev route only exists with SMS_MODE=fake.
  const res = await request.get(`${apiUrl}/v1/dev/otp?phone=${phone}`, {
    headers: { 'X-Market': rules.code },
  });
  expect(res.ok()).toBeTruthy();
  const { code } = (await res.json()) as { code: string };

  // Browsers auto-fill the whole code into one box; the form spreads it and submits.
  await page.getByLabel('Digit 1 of 6').fill(code);
  await expect(page).toHaveURL(/\/account$/);
  await expect(
    page.getByText(`Signed in as ${maskPhone(`${rules.dialCode}${phone}`)}`),
  ).toBeVisible();

  // A reload restores the session from the refresh cookie alone.
  await page.reload();
  await expect(page.getByText(/Signed in as/)).toBeVisible();

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();
});
