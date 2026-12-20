#!/usr/bin/env node
/**
 * kapda is a single store, not a marketplace. Fails when any marketplace leftover
 * (seller, sellerId, resellerMargin, "Share & earn") appears in apps/ or packages/.
 * Runs as part of `pnpm lint`, so CI blocks a reintroduction. See docs/06-tasks.md T1.1.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const scanDirs = ['apps', 'packages'];
const skipDirs = new Set([
  'node_modules',
  'dist',
  '.next',
  'coverage',
  'test-results',
  'playwright-report',
  '.turbo',
]);
const textExt = /\.(m?[jt]sx?|json|css|md|ya?ml|html|svg|txt|env|example)$/i;
const patterns = [
  { re: /\bsellers?\b/i, name: 'seller' },
  { re: /sellerId/i, name: 'sellerId' },
  { re: /resellerMargin/i, name: 'resellerMargin' },
  { re: /share\s*&(amp;)?\s*earn/i, name: 'Share & earn' },
];

const hits = [];

function walk(dir) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const stats = statSync(full);
    if (stats.isDirectory()) {
      if (!skipDirs.has(entry)) walk(full);
      continue;
    }
    if (!textExt.test(entry)) continue;
    const lines = readFileSync(full, 'utf8').split(/\r?\n/);
    lines.forEach((line, i) => {
      for (const { re, name } of patterns) {
        if (re.test(line)) hits.push(`${relative(root, full)}:${i + 1}: ${name}`);
      }
    });
  }
}

for (const dir of scanDirs) {
  try {
    walk(join(root, dir));
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
}

if (hits.length > 0) {
  console.error('Marketplace leftovers found. kapda sells only its own products:');
  for (const hit of hits) console.error(`  ${hit}`);
  process.exit(1);
}
console.log('No marketplace leftovers in apps/ or packages/.');
