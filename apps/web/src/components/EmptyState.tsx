import Link from 'next/link';
import type { ReactNode } from 'react';

export function EmptyState({
  icon,
  title,
  hint,
  action,
}: {
  icon?: ReactNode;
  title: string;
  hint: string;
  action?: { href: string; label: string };
}) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-16 text-center">
      {icon && <div className="text-muted">{icon}</div>}
      <p className="text-lg font-bold text-ink">{title}</p>
      <p className="text-sm text-muted">{hint}</p>
      {action && (
        <Link
          href={action.href}
          className="tap mt-2 inline-flex items-center rounded-pill bg-coral px-6 font-bold text-white"
        >
          {action.label}
        </Link>
      )}
    </div>
  );
}
