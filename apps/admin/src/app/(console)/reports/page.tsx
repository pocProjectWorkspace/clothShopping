'use client';

import { t } from '@kapda/catalog';
import type { MessageKey } from '@kapda/catalog';
import { useState } from 'react';

import { FilterChips } from '@/components/DataTable';
import {
  AgeingReport,
  MovementsReport,
  SellThroughReport,
  SlowMoversReport,
  StockReport,
} from '@/components/reports/InventoryReports';
import { RefundsReport } from '@/components/reports/RefundsReport';
import { SalesReport } from '@/components/reports/SalesReport';
import { useSessionStore } from '@/store/session';

const TABS = [
  'sales',
  'stock',
  'movements',
  'slowMovers',
  'sellThrough',
  'ageing',
  'refunds',
] as const;
const MONEY_TABS: readonly Tab[] = ['sales', 'refunds'];
type Tab = (typeof TABS)[number];

/** One screen, one report at a time. Sales and refunds carry money and are finance-only on the API. */
export default function ReportsPage() {
  const roles = useSessionStore((s) => s.user?.roles ?? []);
  const seesMoney = roles.includes('finance') || roles.includes('admin');
  const tabs = TABS.filter((tab) => seesMoney || !MONEY_TABS.includes(tab));
  const [tab, setTab] = useState<Tab>(seesMoney ? 'sales' : 'stock');

  return (
    <section>
      <h1 className="text-xl font-extrabold">{t('admin.reports.title')}</h1>
      <div className="mt-4">
        <FilterChips
          options={tabs.map((key) => ({
            value: key,
            label: t(`admin.reports.tab.${key}` as MessageKey),
          }))}
          value={tab}
          onChange={(v) => setTab(v as Tab)}
        />
      </div>
      {tab === 'sales' && <SalesReport />}
      {tab === 'stock' && <StockReport />}
      {tab === 'movements' && <MovementsReport />}
      {tab === 'slowMovers' && <SlowMoversReport />}
      {tab === 'sellThrough' && <SellThroughReport />}
      {tab === 'ageing' && <AgeingReport />}
      {tab === 'refunds' && <RefundsReport />}
    </section>
  );
}
