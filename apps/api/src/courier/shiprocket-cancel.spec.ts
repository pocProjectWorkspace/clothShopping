import { describe, expect, it, vi } from 'vitest';

import { ShiprocketCourierProvider } from './shiprocket-courier.provider';

const config = {
  email: 'ops@kapda.in',
  password: 'p',
  pickupPostcode: '560001',
  pickupLocation: 'Primary',
  webhookToken: 't',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe('ShiprocketCourierProvider.cancel', () => {
  it('asks Shiprocket to cancel the shipment by AWB', async () => {
    const fetchFn = vi.fn(async (url: string | URL, init?: RequestInit) => {
      const path = String(url);
      if (path.endsWith('/auth/login')) return json({ token: 'tok' });
      if (path.endsWith('/orders/cancel/shipment/awbs')) {
        expect(JSON.parse(init!.body as string)).toEqual({ awbs: ['AWB123'] });
        return json({ message: 'cancelled' });
      }
      throw new Error(`unexpected ${path}`);
    });
    const provider = new ShiprocketCourierProvider(config, fetchFn as unknown as typeof fetch);
    await expect(provider.cancel('AWB123')).resolves.toBeUndefined();
  });

  it('fails loudly when Shiprocket refuses', async () => {
    const fetchFn = vi.fn(async (url: string | URL) =>
      String(url).endsWith('/auth/login') ? json({ token: 'tok' }) : json({}, 422),
    );
    const provider = new ShiprocketCourierProvider(config, fetchFn as unknown as typeof fetch);
    await expect(provider.cancel('AWB123')).rejects.toThrow(/422/);
  });
});
