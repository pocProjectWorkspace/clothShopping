import { t } from '@kapda/catalog';

import { market, otherMarkets, siteUrls } from '@/lib/market';

/**
 * Names the market and links to the other markets' sites. Bags and sessions are per market, so
 * switching is a plain link to the other domain (docs/03-app-flow.md).
 */
export function MarketSwitch({ compact = false }: { compact?: boolean }) {
  return (
    <p
      className={
        compact
          ? 'flex items-center gap-2 text-xs text-muted'
          : 'mx-4 mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-card border border-line bg-white px-4 py-3 text-sm text-muted'
      }
    >
      <span>{t('market.shoppingIn', { market: market.name, currency: market.currency })}</span>
      {otherMarkets.map((other) => (
        <a
          key={other.code}
          href={siteUrls[other.code]}
          className="font-semibold text-coral underline-offset-2 hover:underline"
        >
          {t('market.switchTo', { market: other.name })}
        </a>
      ))}
    </p>
  );
}
