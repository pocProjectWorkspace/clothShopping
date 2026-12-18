import type { Banner, CouponRule, MarketCode } from '../types.js';

export { demoCategories } from './categories.js';
export { demoProducts } from './products.js';

/** Home page banners per market. Moves to `cms_blocks` in T5.9. */
export const demoBanners: Record<MarketCode, Banner[]> = {
  IN: [
    {
      id: 'banner-in-wedding',
      eyebrow: 'Wedding season sale',
      title: 'Up to 70% off',
      cta: 'Shop now',
      href: '/c/kurtis',
    },
  ],
  AE: [
    {
      id: 'banner-ae-new-season',
      eyebrow: 'New season drop',
      title: 'Up to 60% off',
      cta: 'Shop now',
      href: '/c/co-ords',
    },
  ],
};

/** Coupons per market. Moves to the `coupons` table in T3.2. */
export const demoCoupons: Record<MarketCode, CouponRule[]> = {
  IN: [{ code: 'SAVE50', kind: 'flat', value: 5000, minOrder: 49900 }],
  AE: [{ code: 'SAVE10', kind: 'flat', value: 1000, minOrder: 15000 }],
};
