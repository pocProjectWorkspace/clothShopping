import { demoBanners } from '@kapda/catalog';
import type { Banner } from '@kapda/catalog';

import { marketCode } from './market';

/** Home banners are marketing content with no API yet; they stay demo data until T5.9 (CMS). */
export function listBanners(): Banner[] {
  return demoBanners[marketCode];
}
