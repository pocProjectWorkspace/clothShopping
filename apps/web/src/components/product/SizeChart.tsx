'use client';

import { sizeValue, t } from '@kapda/catalog';
import type { SizeChart as Chart, SizeUnit } from '@kapda/catalog';
import { useState } from 'react';

const UNITS: SizeUnit[] = ['cm', 'in'];

/** The category's size chart, stored in centimetres and shown in centimetres or inches (T6.2). */
export function SizeChart({ chart }: { chart: Chart }) {
  const [unit, setUnit] = useState<SizeUnit>('cm');
  return (
    <div className="overflow-x-auto rounded-card border border-line bg-white p-3">
      <div
        role="radiogroup"
        aria-label={t('product.sizeChartUnits')}
        className="mb-2 flex items-center gap-2 text-xs text-muted"
      >
        <span>{t('product.sizeChartUnits')}</span>
        {UNITS.map((u) => (
          <button
            key={u}
            type="button"
            role="radio"
            aria-checked={unit === u}
            onClick={() => setUnit(u)}
            className={`tap rounded-pill border px-3 py-0.5 font-semibold ${
              unit === u ? 'border-coral bg-coral-soft text-coral' : 'border-line text-ink'
            }`}
          >
            {t(`product.unit.${u}`)}
          </button>
        ))}
      </div>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-xs uppercase tracking-wide text-muted">
            <th scope="col" className="py-1 pe-3 text-start font-semibold">
              {t('product.sizeColumn')}
            </th>
            {chart.columns.map((c) => (
              <th key={c} scope="col" className="py-1 pe-3 text-start font-semibold">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {chart.rows.map((row) => (
            <tr key={row.size} className="border-t border-line">
              <th scope="row" className="py-1.5 pe-3 text-start font-bold text-ink">
                {row.size}
              </th>
              {row.values.map((v, i) => (
                <td key={i} className="py-1.5 pe-3 text-ink">
                  {sizeValue(v, unit)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
