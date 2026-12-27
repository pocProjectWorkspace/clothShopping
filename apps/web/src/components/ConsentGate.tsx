import { cookies } from 'next/headers';

import { ConsentBanner } from '@/components/ConsentBanner';
import { CONSENT_COOKIE } from '@/lib/consent.logic';

/**
 * Streams the cookie banner only to shoppers who have not answered it. Reading the cookie on
 * the server keeps the banner out of the client's hands until it is needed: mounting it after
 * hydration made its late paint the page's LCP, and a head script that checked the cookie gave
 * the browser an early paint point that left the streamed page content waiting behind scripts.
 */
export async function ConsentGate() {
  const jar = await cookies();
  if (jar.has(CONSENT_COOKIE)) return null;
  return <ConsentBanner />;
}
