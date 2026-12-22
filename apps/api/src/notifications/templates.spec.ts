import { describe, expect, it } from 'vitest';

import { renderNotification, templateFor } from './templates';

describe('notification templates', () => {
  it('names a template for every status the shopper hears about and none for the silent ones', () => {
    expect(templateFor('placed')).toBe('notify.placed');
    expect(templateFor('shipped')).toBe('notify.shipped');
    expect(templateFor('pending_payment')).toBeNull();
    expect(templateFor('closed')).toBeNull();
  });

  it('renders the English copy with the brand, the formatted amount and the order link', () => {
    const out = renderNotification('notify.placed', {
      orderNumber: 'IN-0000123',
      amount: 249900,
      currency: 'INR',
      link: 'https://kapda.in/orders/abc',
    });
    expect(out.title).toBe('Order IN-0000123 confirmed');
    expect(out.body).toContain('kapda');
    expect(out.body).toContain('₹2,499');
    expect(out.body).toContain('https://kapda.in/orders/abc');
    expect(out.body).not.toContain('{');
  });

  it('puts the courier and AWB in the shipped message', () => {
    const out = renderNotification('notify.shipped', {
      orderNumber: 'AE-0000007',
      courier: 'fake',
      awb: 'FAKE123',
      link: 'https://kapda.ae/orders/x',
    });
    expect(out.body).toContain('FAKE123');
    expect(out.body).toContain('fake');
  });
});
