# kapda

A single-brand clothing store for India and the UAE: one codebase, two markets. The spec lives in [`docs/`](docs/README.md) and the build backlog in [`docs/06-tasks.md`](docs/06-tasks.md). Read [`CLAUDE.md`](CLAUDE.md) for the rules that always apply.

## Layout

| Path | What it is |
| --- | --- |
| `apps/web` | Shopper web app (Next.js 16) |
| `apps/api` | NestJS 12 API |
| `apps/admin` | Admin console (phase 5) |
| `apps/mobile` | Expo mobile app (phase 7) |
| `packages/catalog` | Shared domain types, pricing in minor units, demo data |
| `packages/ui` | Shared design tokens and components (phase 5) |

## Getting started

Node 22+ and pnpm 10 are required (`corepack enable` gives you pnpm).

```bash
pnpm install
pnpm dev:web     # http://localhost:3000
pnpm dev:api     # http://localhost:4000/v1/products
```

## Checks

```bash
pnpm lint        # eslint, prettier and type checks
pnpm test        # unit tests in every package
pnpm --filter api test:e2e
pnpm build
```

CI runs the same commands on every push and pull request.
