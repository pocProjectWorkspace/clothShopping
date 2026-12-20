import { performance } from 'node:perf_hooks';
import { Client } from '@opensearch-project/opensearch';

import { benchQueries, syntheticDocuments } from './bench-data';
import { productIndexBody } from './index-settings';
import { buildSearchBody } from './search-query';

const PRODUCTS = Number(process.env['BENCH_PRODUCTS'] ?? 10000);
const QUERIES = Number(process.env['BENCH_QUERIES'] ?? 300);
const P95_BUDGET_MS = 150;

function percentile(sorted: number[], p: number): number {
  const i = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, i)]!;
}

/**
 * `pnpm --filter api search:bench`: indexes PRODUCTS synthetic products into a throwaway index,
 * runs QUERIES mixed searches and reports latency. Exits 1 when p95 is at or over the budget.
 */
async function main(): Promise<void> {
  const client = new Client({
    node: process.env['OPENSEARCH_URL'] ?? 'http://localhost:9200',
    requestTimeout: 60000,
    maxRetries: 0,
  });
  const index = `kapda_bench_products_in_${Date.now().toString(36)}`;
  try {
    await client.indices.create({ index, body: productIndexBody() });
    const docs = syntheticDocuments(PRODUCTS, 'IN', 42);
    for (let i = 0; i < docs.length; i += 1000) {
      const chunk = docs.slice(i, i + 1000);
      const res = await client.bulk({
        body: chunk.flatMap((d) => [{ index: { _index: index, _id: d.id } }, d]),
        refresh: false,
      });
      if (res.body.errors) throw new Error('bulk indexing reported errors');
    }
    await client.indices.refresh({ index });
    await client.indices.forcemerge({ index, max_num_segments: 1 });
    const count = (await client.count({ index })).body.count;
    console.log(`Indexed ${count} products into ${index}`);

    const queries = benchQueries(QUERIES, 7);
    const warm = queries.slice(0, 20);
    for (const q of warm) await client.search({ index, body: buildSearchBody(q) });

    const wall: number[] = [];
    const took: number[] = [];
    let hits = 0;
    for (const q of queries) {
      const start = performance.now();
      const res = await client.search({ index, body: buildSearchBody(q), track_total_hits: true });
      wall.push(performance.now() - start);
      took.push(res.body.took);
      const total = res.body.hits.total;
      hits += typeof total === 'number' ? total : (total?.value ?? 0);
    }
    wall.sort((a, b) => a - b);
    took.sort((a, b) => a - b);
    const line = (label: string, xs: number[]) =>
      `${label.padEnd(18)} p50 ${percentile(xs, 50).toFixed(1).padStart(6)} ms   p95 ${percentile(
        xs,
        95,
      )
        .toFixed(1)
        .padStart(6)} ms   p99 ${percentile(xs, 99).toFixed(1).padStart(6)} ms   max ${xs
        .at(-1)!
        .toFixed(1)
        .padStart(6)} ms`;
    console.log(`${QUERIES} queries, ${Math.round(hits / QUERIES)} hits on average`);
    console.log(line('client round trip', wall));
    console.log(line('server took', took));
    const p95 = percentile(wall, 95);
    if (p95 >= P95_BUDGET_MS) {
      console.error(`FAIL: p95 ${p95.toFixed(1)} ms is not under ${P95_BUDGET_MS} ms`);
      process.exitCode = 1;
    } else {
      console.log(`OK: p95 ${p95.toFixed(1)} ms is under ${P95_BUDGET_MS} ms`);
    }
  } finally {
    await client.indices.delete({ index }, { ignore: [404] }).catch(() => undefined);
    await client.close();
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
