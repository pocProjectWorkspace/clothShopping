import { t } from '@kapda/catalog';
import type { SizeChart as Chart } from '@kapda/catalog';

export function SizeChart({ chart }: { chart: Chart }) {
  return (
    <div className="overflow-x-auto rounded-card border border-line bg-white p-3">
      <p className="mb-2 text-xs text-muted">{t('product.sizeChartUnit')}</p>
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
                  {v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
