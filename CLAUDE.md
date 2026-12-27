# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

# kapda: single-brand clothing store (India + UAE)

`kapda` is a placeholder brand name. This is a **single store that sells its own products**. There are no outside sellers, no seller panel and no payouts. India (`IN`, INR, GST) and the UAE (`AE`, AED, 5% VAT) run as **two markets on one codebase**, and each market has its own deployment, database and warehouse. Shoppers use the web app (a PWA) and, from phase 7, a mobile app for iOS and Android that calls the same API.

## Read these before you change anything

| File | What it covers |
| --- | --- |
| `docs/01-requirements.md` | Scope, market rules, functional requirements (IDs such as `AUTH-1` and `STK-3`), non-functional targets, the inventory module |
| `docs/02-implementation-plan.md` | Architecture, the six phases, risks |
| `docs/03-app-flow.md` | Shopper, warehouse and admin journeys, and the order state machine |
| `docs/04-ui-ux.md` | Design tokens, screens and routes, UX patterns |
| `docs/05-schema-and-api.md` | Postgres tables, indexes, Redis and OpenSearch use, REST endpoints |
| `docs/06-tasks.md` | **The build backlog.** Phased tasks with acceptance criteria. Work through it in order |
| `docs/07-production-readiness.md` | Environments, configuration, security, observability and the launch checklist |
| `docs/08-runbook.md` | How deploys run, how to roll back, what to do in an incident |

If a doc and the code disagree, the doc is the intended behaviour. Fix the code, or stop and ask if the doc looks wrong.

## How to work

1. Pick the first task in `docs/06-tasks.md` that is not ticked and whose dependencies are done.
2. Read the requirement IDs it lists, and the code it touches.
3. Implement it with tests. A task is done only when every acceptance criterion passes and `pnpm lint && pnpm test && pnpm --filter api test:e2e && pnpm build` is green.
4. Tick the task (`- [x]`) in `docs/06-tasks.md` in the same commit. Use one commit per task, with a message like `feat(orders): ORD-1 single-status order model (T3.4)`.
5. If a task is too big for one sitting, split it in the tasks file first, then do the parts.
6. Do not start a later phase's tasks until the current phase's gate in `docs/06-tasks.md` passes. Phase 7 (mobile) is the exception: it depends only on Gate 2 and runs beside phases 3 to 6.

## Repository layout

| Path | What it is |
| --- | --- |
| `apps/web` | Shopper web app: Next.js 16 (App Router, Cache Components), Tailwind CSS 4, Zustand |
| `apps/admin` | Staff console on port 3100, including the warehouse screens (Next.js 16; read `apps/admin/AGENTS.md`) |
| `apps/api` | NestJS 12 modular monolith, Zod validation, Vitest |
| `apps/mobile` | Shopper mobile app for iOS and Android: Expo with Expo Router (to be created in phase 7) |
| `packages/catalog` | Shared domain types, pricing rules (minor units), demo data |
| `packages/ui` | Shared design tokens (`tokens.css` for Tailwind, `tokens.ts` for mobile) and components such as the OTP input |
| `infra/` | Terraform for AWS (to be created) |

## Commands

Node 22+ and pnpm 10 are required.

```bash
pnpm install
pnpm dev:web            # http://localhost:3000
pnpm dev:api            # http://localhost:4000/v1/products
pnpm dev:admin          # http://localhost:3100 (staff console)
pnpm dev:mobile         # Expo dev server, once T7.1 lands
pnpm test               # unit tests for every package
pnpm --filter api test:e2e
pnpm --filter api search:reindex   # rebuild the OpenSearch product indexes after db:seed
pnpm lint
pnpm build
```

`docker compose up -d` starts Postgres (5433), Redis (6380) and OpenSearch (9200) locally; the odd ports avoid clashing with native installs. Copy `apps/api/.env.example` to `apps/api/.env` first. The README covers the rest of local setup.

## Working locally

- **Shared packages are consumed from `dist`.** After editing `packages/catalog` (types, `src/api.ts`, the `en` message file) run `pnpm --filter @kapda/catalog build`; after editing `packages/ui` run `pnpm --filter @kapda/ui build`. Otherwise apps and tests see the old build.
- **Run `pnpm format` before `pnpm lint`**: lint includes `prettier --check`, eslint, both package builds and `pnpm -r typecheck`.
- **One unit test file**: `cd apps/api && npx vitest run src/catalogue/csv.spec.ts` (same shape in `apps/web`, `apps/admin`, `packages/*`).
- **One API e2e file**: `cd apps/api && npx vitest run --config vitest.e2e.config.ts test/refunds.e2e-spec.ts`. The e2e global setup migrates `kapda_test` from zero, seeds it and reindexes OpenSearch, so even a single file takes about a minute. The full run is 3 to 7 minutes on a laptop; `test/search-index.e2e-spec.ts` only passes alone locally (it is fine in CI), so run the rest with `--exclude test/search-index.e2e-spec.ts` and that file by itself.
- **E2E suites run in parallel against one database.** Conventions in `apps/api/test/helpers.ts`: each suite owns a phone-number series (the comment at the top lists them) and the seeded variants it may move stock on. A new suite takes a new series and either a fresh variant it creates or one nobody else owns, and cleans up anything it added that other suites count (seeded product and stock totals are asserted elsewhere). `createTestApp()` in `test/app.ts` gives each app its own BullMQ queue prefix and empties those queues on close.
- **Migrations**: edit `apps/api/src/db/schema/*`, then `cd apps/api && pnpm db:generate --name <snake_name>` (needs `DATABASE_URL` set, any value works for generation), check the SQL in `apps/api/drizzle`, then `pnpm db:migrate`. Seeds: `pnpm db:seed`, then `pnpm search:reindex`.
- **Browser tests** need built apps: `pnpm --filter api build`, `pnpm --filter web build`, `pnpm --filter admin build`, then `pnpm --filter web test:e2e` or `pnpm --filter admin test:e2e`. Playwright starts the built API (`node dist/main.js`) and the Next apps itself (web on 3100 for the web suite; admin on 3100 plus web on 3000 for the admin suite) and reuses servers already running locally. Both suites sign in with the fake OTP read from `GET /v1/dev/otp`; the web suite tops up the demo kurta's stock with `POST /v1/dev/stock` before ordering, so repeated local runs never sell it out; the admin suite grants itself a staff role with `POST /v1/dev/staff` and computes TOTP codes with `apps/api/src/auth/totp.ts`.
- **CI** (`.github/workflows/ci.yml`) runs lint, unit tests, build, the container image builds, Terraform validation, the API e2e suite, a web smoke job per market (Playwright, then Lighthouse budgets with `pnpm --filter web perf` from `apps/web/lighthouserc.cjs`) and an admin smoke job (Playwright, then the k6 smoke profile of `scripts/load/k6-launch.js`) on every push to `main`. Check it after pushing: `gh run list --branch main --limit 3`. A green run on `main` triggers `deploy-staging.yml`; a `v*` tag triggers `deploy-production.yml` (see `docs/08-runbook.md`).
- **Container images** build from the repository root: `docker build -f apps/api/Dockerfile .`; the web and admin images take `NEXT_PUBLIC_*` build arguments and set `NEXT_OUTPUT_STANDALONE=1` so Next traces a standalone server.

## How the code fits together

- **API request path.** `MarketMiddleware` resolves the market (host, then `X-Market`, then `MARKET_DEFAULT`) and loads the `markets` row; controllers read it with the `@Market()` decorator (`MarketRecord` from `src/market/market.types`). Every input goes through `ZodValidationPipe`; a failed check answers 400 with `{ message: 'Validation failed', issues }`. `HttpExceptionFilter` passes object bodies through, so services can attach fields such as `reason` or `errors`.
- **Staff access.** `AuthGuard` plus `RolesGuard` with `@Roles(...)`. Staff sessions must be stepped up with TOTP: `/v1/admin/*` answers 403 with `reason: 'totp_enrolment_required'` or `'totp_required'` until then, and the admin app's `probeStaff()` reads that field. `AuditService` is global: pass the transaction so the audit row lands with the change. Dev-only helpers live in `src/dev` and only exist when the SMS or courier provider is in fake mode. `JWT_SECRET`, `JWT_REFRESH_SECRET` and `TOTP_SECRET_KEY` are key rings (`src/auth/key-ring.ts`: `new,old` while rotating; the first key signs, every key verifies). Security headers for the API are set in `src/app.ts`; each Next app sets its own in `next.config.ts`.
- **Database access.** Drizzle through the `DRIZZLE` token (`Db`), transactions typed as `Tx` (exported from `src/orders/orders.service.ts`). Ids are UUIDv7 from `src/db/uuid.ts`. Money columns are `bigint` in `number` mode; `market` columns are `char(2)` and need `.trim()` when compared in JavaScript.
- **Catalogue and search.** The shopper catalogue is read through `CATALOGUE_REPOSITORY` (`PostgresCatalogueRepository.hydrate`) and shaped by `CatalogueService`; shoppers only see products that are `live`, switched on in their market, and have an image and a priced variant. Anything that changes what shoppers see calls `CatalogueEvents.productChanged(productId)` after its transaction commits; `SearchIndexer` listens and rewrites one OpenSearch document per market (or deletes it). Admin product writes live in `src/catalogue/admin-products.service.ts` and the CSV sheet in `product-sheet.service.ts`.
- **Orders and stock.** `OrdersService.transition` is the only way to change an order's status; it writes `order_events` and calls registered `TransitionListener`s inside the transaction (notifications hang off this). `InventoryService` is the only writer of `stock_levels`: `reserve`, `release`, `consume`, `receive`, `adjust` each lock rows and append a `stock_movements` row in the caller's transaction; `on_hand - reserved` is what can be sold.
- **Telemetry.** `src/telemetry/start.ts` is the first import of `main.ts` and starts OpenTelemetry and Sentry when their variables are set. Business counts are log lines through `MetricsService.count` (never a metrics client); unhandled errors reach `ErrorReporter`, which redacts context before the sink sees it. The PII key list and the Sentry `beforeSend` scrubber live in `packages/catalog` (`redactPii`, `scrubErrorEvent`) and are shared by the API, web and admin apps.
- **Background work.** BullMQ queues are declared in `src/jobs/queue.module.ts` (payments, orders, refunds, notifications) with a configurable `QUEUE_PREFIX`; workers and repeatable sweeps live next to the service they serve (`src/refunds`, `src/notifications`, `src/payments`).
- **Partners.** `PaymentProvider`, `CourierProvider`, `SmsProvider` and the notification channel providers each have a live adapter per market and a fake used when `*_MODE=fake`; production config refuses fake modes. Webhooks are verified, stored in `webhook_events`, then processed.
- **Web and admin apps.** Both are thin Next.js 16 clients over the API. `apps/web` uses Cache Components and keeps hidden routes mounted, so Playwright locators are scoped to `getByRole('main')` (see `apps/web/AGENTS.md`). `apps/admin` is client-rendered with a Zustand session store, `authedFetch` (one refresh on 401) and a sidebar built from `src/lib/nav.ts` by role; its list screens share `src/components/DataTable.tsx`. All user-facing strings come from `t()` in `packages/catalog` (`src/messages/en.ts`).

## Rules that always apply

- **Money** is an integer in minor units (paise or fils) and always travels with its currency. Never use floats for money. Never trust a price or total sent by the client: the server prices every cart and order.
- **Market** comes from the request (domain or `X-Market` header) and is resolved once by the market module. Never branch on `if (market === 'AE')` in feature code. Read the value from the market record or a market-specific provider instead.
- **Partners** (payments, couriers, SMS) sit behind interfaces (`PaymentProvider`, `CourierProvider`, `SmsProvider`) with one adapter per market and a fake adapter for tests.
- **Stock** changes only through the inventory service, which writes a `stock_movements` row in the same transaction. Never update `stock_levels` directly.
- **Orders** have one status (see the state machine in `docs/03-app-flow.md`). Every transition goes through the orders service and writes `order_events`.
- **Webhooks** are verified (signature) and stored in `webhook_events` before processing, so they are idempotent.
- **Validation**: every controller input has a Zod schema. Every admin route checks a staff role. Every staff write goes to `audit_log`.
- **Personal data** stays in its market's region. Never log phone numbers, addresses or tokens.
- **Language**: the site is English only, in both markets. Keep user-facing strings in one English message file (`en`) rather than scattered in components, so a language can be added later without a rewrite. `pnpm lint` enforces this for the web, admin and mobile apps with the local rule in `scripts/eslint/no-hardcoded-copy.mjs` (JSX text and `aria-label`, `placeholder`, `title`, `alt` literals). Do not build Hindi, Arabic or right-to-left support.
- **Clients are thin.** The web, admin and mobile apps never price, tax or decide stock. They call the API and render. Shared types, pricing and formatting live in `packages/catalog` and tokens in `packages/ui`, never copied into an app.
- **Next.js 16** differs from older versions. Read `apps/web/AGENTS.md` and the docs in `node_modules/next/dist/docs/` before writing web code.
- **Expo**: read `apps/mobile/AGENTS.md` before writing mobile code. Tokens are stored with `expo-secure-store`, never `AsyncStorage`.
- Do not add a dependency without a reason in the commit message. Prefer what is already in the stack.
