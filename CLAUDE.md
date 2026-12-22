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

Once task T1.2 lands, `docker compose up -d` starts Postgres, Redis and OpenSearch locally.

## Rules that always apply

- **Money** is an integer in minor units (paise or fils) and always travels with its currency. Never use floats for money. Never trust a price or total sent by the client: the server prices every cart and order.
- **Market** comes from the request (domain or `X-Market` header) and is resolved once by the market module. Never branch on `if (market === 'AE')` in feature code. Read the value from the market record or a market-specific provider instead.
- **Partners** (payments, couriers, SMS) sit behind interfaces (`PaymentProvider`, `CourierProvider`, `SmsProvider`) with one adapter per market and a fake adapter for tests.
- **Stock** changes only through the inventory service, which writes a `stock_movements` row in the same transaction. Never update `stock_levels` directly.
- **Orders** have one status (see the state machine in `docs/03-app-flow.md`). Every transition goes through the orders service and writes `order_events`.
- **Webhooks** are verified (signature) and stored in `webhook_events` before processing, so they are idempotent.
- **Validation**: every controller input has a Zod schema. Every admin route checks a staff role. Every staff write goes to `audit_log`.
- **Personal data** stays in its market's region. Never log phone numbers, addresses or tokens.
- **Language**: the site is English only, in both markets. Keep user-facing strings in one English message file (`en`) rather than scattered in components, so a language can be added later without a rewrite. Do not build Hindi, Arabic or right-to-left support.
- **Clients are thin.** The web, admin and mobile apps never price, tax or decide stock. They call the API and render. Shared types, pricing and formatting live in `packages/catalog` and tokens in `packages/ui`, never copied into an app.
- **Next.js 16** differs from older versions. Read `apps/web/AGENTS.md` and the docs in `node_modules/next/dist/docs/` before writing web code.
- **Expo**: read `apps/mobile/AGENTS.md` before writing mobile code. Tokens are stored with `expo-secure-store`, never `AsyncStorage`.
- Do not add a dependency without a reason in the commit message. Prefer what is already in the stack.
