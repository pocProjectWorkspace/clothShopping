import { formatMoney, t } from '@kapda/catalog';
import type { Currency } from '@kapda/catalog';

export function Price({
  amount,
  mrp,
  currency,
  discountPercent,
  size = 'sm',
}: {
  amount: number;
  mrp: number;
  currency: Currency;
  discountPercent: number;
  size?: 'sm' | 'lg';
}) {
  const big = size === 'lg';
  return (
    <p className={`flex flex-wrap items-baseline gap-x-2 ${big ? 'text-xl' : 'text-base'}`}>
      <span className="font-extrabold text-ink">{formatMoney(amount, currency)}</span>
      {discountPercent > 0 && (
        <>
          <span className={`text-muted line-through ${big ? 'text-base' : 'text-sm'}`}>
            {formatMoney(mrp, currency)}
          </span>
          <span className={`font-bold text-success ${big ? 'text-base' : 'text-sm'}`}>
            {t('product.off', { percent: discountPercent })}
          </span>
        </>
      )}
    </p>
  );
}
