import { describe, expect, it, vi } from 'vitest';

import { ShiprocketCourierProvider } from './shiprocket-courier.provider';

const config = {
  email: 'ops@example.test',
  password: 'secret',
  pickupPostcode: '110001',
  pickupLocation: 'Primary',
  webhookToken: 't',
};
const query = {
  market: 'IN' as const,
  location: { postal: '560001' },
  fallbackEtaDays: { min: 3, max: 5 },
};

function fetchStub(serviceability: unknown, status = 200) {
  return vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const href = String(url);
    if (href.endsWith('/auth/login')) {
      expect(JSON.parse(String(init?.body))).toEqual({
        email: config.email,
        password: config.password,
      });
      return new Response(JSON.stringify({ token: 'tok-1' }), { status: 200 });
    }
    expect(new Headers(init?.headers).get('authorization')).toBe('Bearer tok-1');
    expect(href).toContain('pickup_postcode=110001');
    expect(href).toContain('delivery_postcode=560001');
    return new Response(JSON.stringify(serviceability), { status });
  });
}

describe('ShiprocketCourierProvider', () => {
  it('logs in once, then maps the courier list to serviceability, COD and lead time', async () => {
    const fetchFn = fetchStub({
      status: 200,
      data: {
        available_courier_companies: [
          { courier_name: 'Delhivery Surface', cod: 1, estimated_delivery_days: '4' },
          { courier_name: 'Xpressbees', cod: 0, estimated_delivery_days: '2' },
        ],
      },
    });
    const provider = new ShiprocketCourierProvider(config, fetchFn as unknown as typeof fetch);
    const first = await provider.checkServiceability(query);
    expect(first).toEqual({
      serviceable: true,
      codAvailable: true,
      etaDays: { min: 2, max: 4 },
      courier: 'shiprocket',
    });
    await provider.checkServiceability(query);
    const logins = fetchFn.mock.calls.filter(([u]) => String(u).endsWith('/auth/login'));
    expect(logins).toHaveLength(1);
  });

  it('treats an empty courier list as not serviceable', async () => {
    const fetchFn = fetchStub({ status: 404, data: { available_courier_companies: [] } }, 404);
    const provider = new ShiprocketCourierProvider(config, fetchFn as unknown as typeof fetch);
    expect(await provider.checkServiceability(query)).toEqual({
      serviceable: false,
      codAvailable: false,
      etaDays: null,
      courier: 'shiprocket',
    });
  });
});
