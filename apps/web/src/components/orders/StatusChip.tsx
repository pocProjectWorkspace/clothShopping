import { t } from '@kapda/catalog';
import type { MessageKey, OrderStatusView } from '@kapda/catalog';

const TONE: Record<OrderStatusView, string> = {
  pending_payment: 'bg-cream text-ink',
  placed: 'bg-coral-soft text-coral',
  packed: 'bg-coral-soft text-coral',
  shipped: 'bg-coral-soft text-coral',
  delivered: 'bg-success/10 text-success',
  cancelled: 'bg-line text-muted',
  rto: 'bg-line text-muted',
  return_requested: 'bg-cream text-ink',
  closed: 'bg-line text-muted',
};

export function StatusChip({ status }: { status: OrderStatusView }) {
  return (
    <span
      className={`shrink-0 rounded-pill px-2.5 py-1 text-xs font-bold ${TONE[status]}`}
      data-testid="order-status"
    >
      {t(`orders.status.${status}` as MessageKey)}
    </span>
  );
}
