import { expect } from '@playwright/test';
import type { APIRequestContext, Page } from '@playwright/test';

import { freshNationalPhone, rules } from './market';

const apiUrl = process.env['API_URL'] ?? 'http://localhost:4000';

/** Signs in through /login with a code read back from the fake SMS adapter. Lands on /account. */
export async function signInViaOtp(
  page: Page,
  request: APIRequestContext,
  lands: RegExp = /\/account$/,
): Promise<string> {
  const phone = freshNationalPhone();
  // A caller already on /login (with a ?next=) keeps its URL.
  if (!new URL(page.url()).pathname.startsWith('/login')) await page.goto('/login');
  await page.getByLabel('Mobile number').fill(phone);
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page.getByText(/Enter the 6-digit code we sent to/)).toBeVisible();
  const res = await request.get(`${apiUrl}/v1/dev/otp?phone=${phone}`, {
    headers: { 'X-Market': rules.code },
  });
  expect(res.ok()).toBeTruthy();
  const { code } = (await res.json()) as { code: string };
  await page.getByLabel('Digit 1 of 6').fill(code);
  await expect(page).toHaveURL(lands);
  return phone;
}
