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
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
docker compose up -d        # Postgres 17, Redis 7 and OpenSearch 2 (see docker-compose.yml)
pnpm dev:web                # http://localhost:3000
pnpm dev:api                # http://localhost:4000/v1/products
```

## Local infrastructure

`docker compose up -d` starts three services with health checks. Postgres and Redis are published on 5433 and 6380 so they never clash with a native install on the usual ports. Data lives in named volumes; `docker compose down -v` wipes them.

| Service | Port | Credentials | Notes |
| --- | --- | --- | --- |
| Postgres 17 | 5433 | `kapda` / `kapda` | Databases `kapda` (dev) and `kapda_test` (e2e, migrated from zero on each run) |
| Redis 7 | 6380 | none | OTP challenges, rate limits, hot carts, BullMQ |
| OpenSearch 2 | 9200 | none (security plugin off locally) | One `products` index per market |

### Database

Schema lives in `apps/api/src/db/schema` (Drizzle ORM); SQL migrations in `apps/api/drizzle`.

```bash
pnpm --filter api db:migrate     # apply migrations to DATABASE_URL
pnpm --filter api db:seed        # upsert markets (IN, AE)
pnpm --filter api db:generate    # after editing the schema: write a new migration
pnpm --filter api test:e2e       # migrates kapda_test from zero, seeds it, runs the API suite
```

OpenSearch needs about 1 GB of memory. If it fails to start on Linux, raise `vm.max_map_count` to 262144.

## Checks

```bash
pnpm lint        # eslint, prettier and type checks
pnpm test        # unit tests in every package
pnpm --filter api test:e2e
pnpm build
```

CI runs the same commands on every push and pull request.
