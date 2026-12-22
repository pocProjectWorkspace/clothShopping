import { describe, expect, it, vi } from 'vitest';

import type { BookingInput } from './courier.provider';
import { ShiprocketCourierProvider } from './shiprocket-courier.provider';

const config = {
  email: 'ops@kapda.in',
  password: 'p',
  pickupPostcode: '560001',
  pickupLocation: 'Primary',
  webhookToken: 't',
};

const input: BookingInput = {
  direction: 'forward',
  orderId: 'o-1',
  orderNumber: 'IN-0000001',
  market: 'IN',
  currency: 'INR',
  codAmount: 69800,
  shipTo: {
    name: 'Asha',
    phone: '+919876543210',
    line1: '12 MG Road',
    city: 'Bengaluru',
    region: 'Karnataka',
    postalCode: '560001',
  },
  items: [{ title: 'Kurta', sku: 'KUR-M', quantity: 2, unitPrice: 34900 }],
  weightGrams: 700,
};

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

describe('ShiprocketCourierProvider.book', () => {
  it('creates the order, assigns an AWB and fetches the label, with one login', async () => {
    const fetchFn = vi.fn(async (url: string | URL, init?: RequestInit) => {
      const path = String(url);
      if (path.endsWith('/auth/login')) return json({ token: 'tok' });
      if (path.endsWith('/orders/create/adhoc')) {
        const body = JSON.parse(init!.body as string) as Record<string, unknown>;
        expect(body['payment_method']).toBe('COD');
        expect(body['billing_phone']).toBe('9876543210');
        expect(body['pickup_location']).toBe('Primary');
        return json({ order_id: 11, shipment_id: 22 });
      }
      if (path.endsWith('/courier/assign/awb')) {
        expect(JSON.parse(init!.body as string)).toEqual({ shipment_id: 22 });
        return json({ response: { data: { awb_code: 'AWB123', courier_name: 'Delhivery' } } });
      }
      if (path.endsWith('/courier/generate/label')) {
        return json({ label_url: 'https://labels.example/AWB123.pdf' });
      }
      throw new Error(`unexpected ${path}`);
    });
    const provider = new ShiprocketCourierProvider(config, fetchFn as unknown as typeof fetch);
    const booking = await provider.book(input);
    expect(booking).toEqual({
      awb: 'AWB123',
      courier: 'Delhivery',
      label: { url: 'https://labels.example/AWB123.pdf' },
      etaDays: null,
    });
    const logins = fetchFn.mock.calls.filter(([u]) => String(u).endsWith('/auth/login'));
    expect(logins).toHaveLength(1);
  });

  it('fails loudly when Shiprocket assigns no AWB', async () => {
    const fetchFn = vi.fn(async (url: string | URL) => {
      const path = String(url);
      if (path.endsWith('/auth/login')) return json({ token: 'tok' });
      if (path.endsWith('/orders/create/adhoc')) return json({ shipment_id: 22 });
      return json({ response: { data: {} } });
    });
    const provider = new ShiprocketCourierProvider(config, fetchFn as unknown as typeof fetch);
    await expect(provider.book(input)).rejects.toThrow(/no AWB/);
  });
});
