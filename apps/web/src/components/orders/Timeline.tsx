import { t } from '@kapda/catalog';
import type { MessageKey, OrderStatusView } from '@kapda/catalog';

import { CheckIcon } from '@/components/icons';
import { timelineFor } from '@/lib/orders.logic';

/** Vertical progress of an order: done steps ticked, the current one highlighted. */
export function Timeline({ status }: { status: OrderStatusView }) {
  const steps = timelineFor(status);
  return (
    <ol aria-label={t('orders.timeline')} className="flex flex-col">
      {steps.map((step, i) => {
        const last = i === steps.length - 1;
        const dot =
          step.state === 'done'
            ? 'bg-success text-white'
            : step.state === 'current'
              ? 'bg-coral text-white ring-4 ring-coral-soft'
              : 'border-2 border-line bg-white';
        return (
          <li
            key={step.key}
            aria-current={step.state === 'current' ? 'step' : undefined}
            className="relative flex gap-3 pb-5 last:pb-0"
          >
            {!last && (
              <span
                aria-hidden
                className={`absolute top-5 left-[9px] h-full w-0.5 ${
                  step.state === 'done' ? 'bg-success' : 'bg-line'
                }`}
              />
            )}
            <span
              aria-hidden
              className={`relative z-10 mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full ${dot}`}
            >
              {step.state === 'done' && <CheckIcon size={12} />}
            </span>
            <span
              className={`text-sm ${
                step.state === 'upcoming' ? 'text-muted' : 'font-bold text-ink'
              }`}
            >
              {t(`orders.step.${step.key}` as MessageKey)}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
