import { t } from '@kapda/catalog';

import { StarIcon } from './icons';

function compact(n: number): string {
  return n >= 1000 ? `${(Math.trunc(n / 100) / 10).toString()}k` : n.toString();
}

export function RatingBadge({ rating, count }: { rating: number; count: number }) {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-md bg-white/95 px-1.5 py-0.5 text-xs font-bold text-ink shadow-card"
      aria-label={`${rating.toFixed(1)}, ${t('card.ratings', { count })}`}
    >
      {rating.toFixed(1)}
      <StarIcon size={12} className="text-success" />
      <span className="font-medium text-muted">{compact(count)}</span>
    </span>
  );
}
