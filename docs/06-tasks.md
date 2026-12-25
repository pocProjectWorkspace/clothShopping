# 6. Build backlog

Work top to bottom. Each task lists the requirement IDs it covers (see `01-requirements.md`), what it depends on, and its acceptance criteria. Tick a task in the same commit that finishes it. A phase ends at its **gate**: do not start the next phase's dependent work until the gate passes on staging. Phase 7 (mobile) depends only on Gate 2 and runs beside phases 3 to 6.

Definition of done for every task: acceptance criteria met, unit and API tests added, `pnpm lint && pnpm test && pnpm --filter api test:e2e && pnpm build` green, no `TODO` left without a task here, and the relevant doc updated if behaviour changed.

---

## Phase 0: Scaffold (week 1)

No code exists yet; the docs describe the monorepo the later phases assume. Phase 0 builds that starting point and nothing more: demo data, no database, no marketplace fields.

- [x] **T0.1 Monorepo.** pnpm 10 workspace with `apps/*` and `packages/*`, Node 22, TypeScript strict, ESLint and Prettier, Vitest, root scripts `dev:web`, `dev:api`, `lint`, `test`, `build`, `.gitignore`, `.nvmrc`, README, and `.github/workflows/ci.yml` running lint, test and build.
  - Acceptance: `pnpm install && pnpm lint && pnpm test && pnpm build` pass; CI runs on push.
- [x] **T0.2 Shared catalogue package.** `packages/catalog` with domain types (`Market`, `Money`, `Category`, `Product`, `Variant`), pricing in minor units (line totals, discount percent, bag totals), the `en` message file, and demo data: 8 categories and about 24 products with size and colour variants priced in INR and AED. Depends on T0.1.
  - Acceptance: unit tests cover pricing with integers only; `grep -ri "seller" packages` returns nothing.
- [x] **T0.3 API.** NestJS 12 app in `apps/api` with Zod validation, a `CatalogueRepository` interface with a demo-data implementation, `GET /v1/categories`, `GET /v1/products` (category, query, sort, page), `GET /v1/products/:slug`, `POST /v1/cart/price` and `GET /v1/health`; Vitest unit tests and supertest e2e behind `test:e2e`. Depends on T0.2.
  - Acceptance: every endpoint has an e2e test including a 400 for invalid input; the server prices the cart from demo data and ignores any client price.
- [x] **T0.4 Shopper web.** Next.js 16 App Router with Cache Components in `apps/web`, Tailwind CSS 4 with the Bazaar Pop tokens in `globals.css`, a Zustand bag store persisted in the browser, `apps/web/AGENTS.md`, and the screens marked phase 0 in `04-ui-ux.md`: home, category, search, product, wishlist and bag, reading `packages/catalog` demo data for now, with a plain share button on the product page. Depends on T0.2.
  - Acceptance: the three screens match `docs/images` at phone width; a Playwright smoke test loads home, a product and the bag; no user-facing string outside the `en` message file; `pnpm build` is clean.

**Gate 0:** `pnpm lint && pnpm test && pnpm --filter api test:e2e && pnpm build` green locally and in CI, and the three reference screens render.

## Phase 1: Foundations (weeks 1 to 2)

- [x] **T1.1 No marketplace leftovers.** The scaffold must not carry `Seller`, `sellerId`, `resellerMargin` or "Share & earn" anywhere, and the product page has a plain share button only. Verify, and add a CI check so they cannot return.
  - Acceptance: `grep -ri "seller" apps packages` returns nothing except comments that explain the rule; the check runs in CI and fails on a planted `sellerId`.
- [x] **T1.2 Local infrastructure.** Add `docker-compose.yml` with Postgres 17, Redis 7 and OpenSearch 2, plus `.env.example` for each app.
  - Acceptance: `docker compose up -d` and then `pnpm dev:api` start with no manual steps; the README documents it.
- [x] **T1.3 Configuration module.** Typed config loaded from env with Zod (`apps/api/src/config`). The app fails to start on missing or invalid values.
  - Acceptance: a unit test shows start-up fails with a clear message when `DATABASE_URL` is missing.
- [x] **T1.4 Database and migrations.** Add Drizzle ORM and drizzle-kit, a `db` module, a migration runner, and the `markets` table seeded with `IN` and `AE`.
  - Acceptance: `pnpm --filter api db:migrate` creates the schema from zero; `db:seed` loads markets (T2.6 extends it with the demo catalogue once its tables exist); e2e tests run against a throwaway database.
- [x] **T1.5 Market resolution.** Middleware that sets the request market from the host (`kapda.in`, `kapda.ae`, localhost uses `X-Market`, default `IN`), and a `MarketContext` provider.
  - Covers: market rules (1.2).
  - Acceptance: e2e tests show that `/v1/products` with `X-Market: AE` returns AED prices and that an unknown market returns 400.
- [x] **T1.6 Money and tax helpers.** Generalise `packages/catalog` pricing to `{ amount, currency }` in minor units, with `formatMoney(amount, currency)`, GST and VAT-inclusive tax calculation, and rounding rules.
  - Acceptance: tests cover INR (₹1,299) and AED (AED 129.00) formatting in English, 5% VAT extraction from inclusive prices, and GST at 5% and 12%.
- [x] **T1.7 Errors, logging and health.** A global exception filter with a consistent error shape, a request id, structured JSON logs with PII redaction, and `/health` checking DB and Redis.
  - Acceptance: a test shows a phone number in a request body never appears in logs.
- [x] **T1.8 CI.** Extend `.github/workflows/ci.yml` with Postgres and Redis services, migrations, e2e tests and a Playwright smoke test of the web home page.
  - Acceptance: CI is green on a pull request.

**Gate 1:** the API runs on Postgres locally and in CI, the market switch works, and no marketplace code is left.

## Phase 2: Identity and catalogue (weeks 3 to 5)

- [x] **T2.1 Users, roles and addresses tables** (`users`, `user_roles`, `refresh_tokens`, `addresses`, `consents`). Covers AUTH-3.
- [x] **T2.2 Phone OTP sign-in.** `POST /auth/otp` and `POST /auth/verify`, with OTP in Redis (5-minute TTL, hashed), 5 tries per hour per number and per IP, `SmsProvider` with MSG91 (IN), a UAE adapter and a fake adapter. Covers AUTH-1.
  - Acceptance: e2e tests cover success, wrong code, expiry, rate limit and a new-user sign-up.
- [x] **T2.3 Tokens and sessions.** JWT access token (15 minutes) and a rotating refresh token (30 days, httpOnly, Secure, SameSite=Lax cookie on web); refresh reuse revokes the token family; `POST /auth/logout`. Covers AUTH-2.
- [x] **T2.4 Roles guard.** `@Roles()` decorator and guard; staff accounts need TOTP 2-step verification.
  - Acceptance: e2e tests show a shopper gets 403 on `/admin/*`.
- [x] **T2.5 Account API.** `GET /me`, address CRUD with market-specific validation (PIN for IN; emirate and area for AE, rules read from the market record), `POST /me/data-export`, `DELETE /me` (delete personal data now; order anonymisation joins in T3.4 once orders exist). Covers privacy NFR. Wishlist moved to T2.6, which creates its table.
  - Acceptance: e2e tests cover both markets' address rules, the single default address, export, and that a deleted account cannot sign in with its old session and starts fresh on the next sign-in.
- [x] **T2.6 Catalogue tables** (`categories`, `products`, `product_markets`, `product_media`, `variants`, `variant_prices`, `reviews`, `wishlist_items`) and a `CatalogueRepository` on Postgres replacing demo data; `GET|PUT /me/wishlist` on top. Covers CAT-1, CAT-2, CAT-3.
  - Acceptance: existing catalogue e2e tests pass against Postgres; a product switched off in `AE` is invisible on the AE domain.
- [x] **T2.7 Media pipeline.** S3 presigned uploads, CloudFront delivery, resizing to AVIF and WebP at 320, 640 and 1080 px.
- [x] **T2.8 Search.** OpenSearch index per market fed by catalogue and stock events; autocomplete, typo tolerance, a synonym file for local clothing terms, facets (size, colour, price, fabric, rating) and sort. Covers SRCH-1. Split into T2.8a to T2.8c; ticked when all three are.
  - [x] **T2.8a Search index.** OpenSearch client module; one `products` index per market behind an alias, with a synonym list for local clothing terms (`apps/api/src/search/synonyms.ts`) applied at search time and an edge n-gram field for autocomplete; `SearchIndexer` builds one document per product and market from the Postgres catalogue (summary card, sizes, colour, fabric, price, rating, `inStock` flag), `reindexAll()` swaps the alias to a fresh index, and `indexProduct(id)` is fed by catalogue events (media changes now; product edits in T5.2 and stock changes in T5.3 emit the same event). `pnpm --filter api search:reindex`; `/health` gains a `search` check.
    - Acceptance: reindexing the demo catalogue gives 24 documents in IN and 22 in AE; attaching media re-indexes that product; the API still serves the catalogue when OpenSearch is down.
  - [x] **T2.8b Search API.** `GET /search` with `q`, `category`, `size`, `colour`, `fabric`, `priceMin`, `priceMax`, `ratingMin`, `sort`, `page`, `pageSize`; results are summary cards straight from the index plus facets (sizes, colours, fabrics, price min and max, rating thresholds); typo tolerance; `GET /search/suggest?q=` autocomplete over titles and categories.
    - Acceptance: "kurta" finds "kurti"; "kurat" finds kurtas; a filter narrows results and facet counts; AE results omit products switched off in AE.
  - [x] **T2.8c Search benchmark.** `pnpm --filter api search:bench` indexes 10,000 synthetic products into a throwaway index, runs 300 mixed queries (words, typos, filters, sorts) and prints p50, p95 and p99; exits non-zero when p95 is 150 ms or more.
    - Acceptance: p95 under 150 ms on 10,000 seeded products; the measured numbers are recorded here.
    - Measured 2026-12-21 on a developer laptop against the compose OpenSearch 2.19 single node (512 MB heap), 10,000 products, 300 queries averaging 440 hits: client round trip p50 10.8 ms, p95 26.8 ms, p99 45.1 ms; server `took` p50 6 ms, p95 20 ms, p99 31 ms. Re-run on staging before Gate 2 sign-off.
- [x] **T2.9 Web reads the API.** Replace direct demo-data imports in `apps/web` with server-side API calls with caching; add `/login` with OTP boxes and auto-fill. Split into T2.9a and T2.9b; ticked when both are.
  - [x] **T2.9a Web reads the API.** The API's response shapes move to `packages/catalog` (`api.ts`) so both sides share them. `apps/web/src/lib/catalogue.ts` becomes server-side calls to the API (`API_URL`, `X-Market`) under `'use cache'` with a short-lived profile, so pages stay request-rendered inside `<Suspense>` and `next build` needs no API; home, categories, category, search (via `GET /search`) and product pages render those shapes; the bag prices through `POST /cart/price` and the wishlist loads through `GET /products?ids=` (new). Home banners stay demo data until T5.9. Playwright starts the API and the web app together; CI's web job gets Postgres, Redis and OpenSearch.
    - Acceptance: no `demoProducts`, `demoCategories`, `demoCoupons` or `queryProducts` import remains in `apps/web` (banners excepted); Playwright covers home, a category, a search and a product page rendering from the API, plus the bag total from the server.
  - [x] **T2.9b Sign in.** `/login` with the market's dial code, a phone field, OTP boxes with `autocomplete="one-time-code"` auto-fill and a resend timer, calling `POST /auth/otp` and `POST /auth/verify` (web client, refresh cookie); the access token lives in memory and is refreshed through `POST /auth/refresh`; `/account` shows the signed-in phone and a sign-out button. A fake-SMS-only route `GET /dev/otp?phone=` (mounted only when `SMS_MODE=fake`) lets Playwright read the code.
    - Acceptance: a Playwright test signs in with the fake SMS adapter and sees the account page; the route is absent when `SMS_MODE=live`.

**Gate 2:** a shopper can sign in and browse a real catalogue in both markets.
  - Checked 2026-12-21 locally and in CI: the Playwright journeys (home, category, search, product, bag with the market coupon, sign in with a one-time code, reload, sign out) pass against the API for an `IN` build and an `AE` build, and the API e2e suite (92 tests) is green. There is no staging environment yet (T6.3 and T6.5 create it), so the search benchmark re-run on staging carries over to Gate 3. Phase 3 and Phase 7 may start.

## Phase 3: Cart, checkout and payments (weeks 6 to 8)

- [x] **T3.1 Server cart.** `GET /cart`, `PUT /cart/items/:variantId`, `POST /cart/merge`, with Redis hot copy and Postgres persistence, and the guest bag merged at sign-in. Covers CART-1, CART-2. Split:
  - [x] **T3.1a Cart API.** `carts` and `cart_items` tables (one cart per user), a Redis hot copy read first and rewritten on every change (Postgres is the source of truth), and signed-in routes `GET /cart`, `PUT /cart/items/:variantId` (`{quantity}`, 0 removes), `PUT /cart/coupon` and `POST /cart/merge` (the guest bag's items and coupon; quantities add up to the cap, items not sold in the market are skipped and reported). Every answer is the priced cart from the same pricing code as `POST /cart/price`; lines that have stopped being sold are dropped and listed under `removed`.
    - Acceptance: e2e tests cover the empty cart, add, change, remove, coupon, merge (sum, cap, skipped items), the hot copy surviving a Postgres-only read, and 401 without a token.
  - [x] **T3.1b Web bag on the account.** Signed in, the bag page, the add-to-bag button and the bag count read and write the server cart; as a guest they keep using the device bag and `POST /cart/price`. At sign-in the device bag is merged with `POST /cart/merge` and then cleared.
    - Acceptance: a Playwright test adds an item as a guest, signs in, and sees the item in the bag and the count in the header.
- [x] **T3.2 Coupons and fees per market.** `coupons` and `coupon_redemptions`; flat and percent coupons, minimum order, per-user limits; delivery fee and free-delivery threshold from `markets`.
- [x] **T3.3 Serviceability and delivery date.** `GET /serviceability?postal=` through `CourierProvider` (Shiprocket for IN, a UAE adapter for AE) with Redis caching.
- [x] **T3.4 Order model.** `orders`, `order_items`, `order_events`, and the single-status state machine from `03-app-flow.md`, with guarded transitions. Covers ORD-1.
  - Acceptance: a unit test proves every disallowed transition throws.
- [x] **T3.5 Place order with stock reservation.** `POST /orders` re-prices the cart, reserves stock through the inventory service (T5.3 may start early for this), snapshots titles, prices and address, and takes an idempotency key. Covers CHK-1, STK-3, STK-4.
  - Acceptance: a concurrency test with 20 parallel orders for the last unit produces exactly 1 order.
- [x] **T3.6 Payments.** `PaymentProvider` with Razorpay (IN: UPI, cards, wallets, EMI) and the chosen UAE gateway (cards, Apple Pay); `POST /orders/:id/pay`; signed webhooks into `webhook_events`; the order moves to `placed` only on a verified capture. Covers CHK-2. Split:
  - [x] **T3.6a Provider, pay and webhooks.** `payments` and `webhook_events` tables; `PaymentProvider` with a Razorpay adapter, a generic UAE gateway adapter and a fake, chosen by `PAYMENT_MODE`; `POST /orders/:id/pay` creates the gateway order once per order; `POST /webhooks/:provider` verifies the signature, stores the event and moves the order to `placed` only on a capture whose amount and currency match.
    - Acceptance: a replayed webhook is ignored; a bad signature is refused and stored nowhere; a failed payment keeps the order in `pending_payment` with its stock held, and a later capture still places it.
  - [x] **T3.6b Payment timeout.** A BullMQ job queued when an online order is created cancels it and releases its stock if it is still `pending_payment` after 30 minutes.
    - Acceptance: the job is a no-op for an order that was paid in time.
- [x] **T3.7 Cash on delivery.** COD choice places the order immediately; a COD limit per order value and per PIN or area.
- [x] **T3.8 Tax invoices.** Invoice per order with the store's GSTIN or TRN, sequential numbering per market and financial year, and a PDF in S3. Covers INVC-1.
- [x] **T3.9 Checkout UI.** `/checkout` with address picker, delivery date, payment options, COD note and order summary; `/orders/[id]/success`. Split:
  - [x] **T3.9a Checkout page.** `/checkout` behind sign-in (`/login?next=`), saved-address picker with an add-address form built from the market's address rules, delivery date from serviceability, payment options with the COD note (cap or location), order summary from the account cart, and place order with an idempotency key; a COD order lands on `/orders/[id]/success`.
    - Acceptance: Playwright places a COD order in both markets and sees the order number on the success page.
  - [x] **T3.9b Payment page.** `/checkout/pay/[orderId]` opens the gateway from the intent `POST /orders/:id/pay` returns (Razorpay Checkout.js, the UAE hosted page, or the fake gateway's dev capture route), polls the order until it is placed, and offers a retry; `/orders/[id]/success` shows number, delivery window and total.
    - Acceptance: Playwright pays an online order through the fake gateway in both markets.

**Gate 3:** a shopper can place and pay for a real order in both markets on staging.
  - Checked 2026-12-22 locally and in CI: Playwright places a cash-on-delivery order and pays an online order through the fake gateway from the checkout screens for an `IN` build and an `AE` build, and the API e2e suite (128 tests) covers stock reservation under 20 parallel orders, signed payment webhooks with replay, the 30-minute payment timeout, COD limits and invoices. There is still no staging environment and no live gateway keys (T6.3 and T6.5 create staging; the real-gateway run on staging carries to Gate 6). Phase 4 may start.

## Phase 4: Fulfilment and returns (weeks 9 to 11)

- [x] **T4.1 Shipments.** `shipments` and `shipment_events`; book the courier and fetch the AWB and label when an order is packed; tracking webhooks move the order to `shipped`, `delivered` or `rto`. Covers FUL-1. Split:
  - [x] **T4.1a Pack and book.** `audit_log` and an `AuditService` (the first warehouse write needs them); `shipments` and `shipment_events`; `CourierProvider.book` on the Shiprocket, UAE and fake adapters; `GET /admin/warehouse/queue` (placed orders, oldest promised date first) and `POST /admin/orders/:id/pack` for the warehouse role, which books the courier, keeps the label in private storage, moves the order to `packed` and writes the audit row; `GET /admin/orders/:id/label.pdf`.
  - [x] **T4.1b Tracking.** `POST /webhooks/courier/:provider` verified and stored in `webhook_events`; scans become `shipment_events`; the first pickup scan moves the order to `shipped` and turns its reservations into sales, delivery to `delivered`, a failed return to `rto`; the shopper's order view shows the shipment.
- [x] **T4.2 Cancellation.** `POST /orders/:id/cancel` before dispatch by the shopper or support; stock released; prepaid refund started.
- [x] **T4.3 Returns and exchanges.** `returns` and `return_items`; the shopper picks items, reason and photos within the window from `markets.return_window_days`; reverse pickup booked; a credit note issued. Covers ORD-2. Split:
  - [x] **T4.3a Request.** `returns` and `return_items` (with the foreign keys `invoices.return_id` and `refunds.return_id` were waiting for); `POST /orders/:id/returns/photos` keeps the shopper's photos in private storage; `POST /orders/:id/returns` for a delivered order within `return_window_days` of the delivery scan, with items (never more than is left to return), a reason, photos and, for an exchange, a replacement size of the same product that is in stock; the order moves to `return_requested`; `OrderView` gains `returns`, `canReturn` and `returnableUntil`.
  - [x] **T4.3b Approve, pick up, receive.** Support approves (books the reverse pickup through the market's courier as a `return` shipment) or rejects with a note; return-shipment scans move the return to `picked_up`; the warehouse receives each item as good (back on the shelf through the inventory service) or damaged (written off with a reason); `GET /admin/returns` and the return's photos for staff; every step audited.
  - [x] **T4.3c Settle.** A credit note (`invoices` kind `credit_note`) for the received items and a `pending` refund for a return; a replacement order with a zero total for an exchange, reserved and placed into the warehouse queue; the return moves to `refunded`, and the order to `closed` when nothing is open; a nightly job closes delivered orders whose window has ended.
- [x] **T4.4 Refunds.** `refunds` to the original method through the gateway, and bank or wallet refunds for COD orders; reconciliation report.
- [x] **T4.5 Notifications.** Template-based SMS, WhatsApp, email and push on each status change, in English, with retries in BullMQ. Covers ORD-3.
- [x] **T4.6 Order tracking UI.** `/orders`, `/orders/[id]` with a status timeline, cancel and return actions, and `/orders/[id]/return`.

**Gate 4:** an order can be packed, shipped, delivered, returned and refunded end to end on staging.
  - Checked 2026-12-23 locally and in CI: the API e2e suite (152 tests) walks orders through pack with a courier booking and label, tracking webhooks with replay, delivery, cancellation with stock release, return requests with photos, approval with a reverse pickup, warehouse receipt with good and damaged units, settlement by credit note, refund or replacement order, refunds through the fake gateway with its webhook, bank payouts for cash orders, the refund report, and order updates on every channel with retries; Playwright cancels and returns orders from the new order screens for an `IN` build. There is still no staging environment (T6.3 and T6.5 create it), so the end-to-end run on staging carries over to Gate 6. Phase 5 may start.

## Phase 5: Admin console and inventory (weeks 10 to 13)

- [x] **T5.1 Admin app shell.** `apps/admin` (Next.js 16) with staff sign-in plus TOTP, role-based navigation, a shared `packages/ui` with the Bazaar Pop tokens, and data tables.
  - [x] **T5.1a Tokens package and admin shell with staff sign-in.** `packages/ui` holds the Bazaar Pop tokens (`tokens.css` for Tailwind's `@theme`, `tokens.ts` for the mobile app) and the shared OTP input, and the web app imports them. `apps/admin` (Next.js 16, port 3100): staff sign-in with phone OTP, then 2-step verification (enrol an authenticator app on first sign-in, verify on later ones) using the API's `totp_enrolment_required` and `totp_required` answers; sidebar navigation that shows only the sections the staff member's roles allow; a dashboard home; sign-out. Vitest covers the navigation rules; root lint, typecheck and build cover the app in CI.
  - [x] **T5.1b Data tables and first lists.** A shared data table (sorting, filters, paging, empty and error states) and the admin's first screens on routes the API already has: the warehouse queue, returns by status with approve, reject and receive, and refunds by status with the finance completion and the report. A dev-only route grants a staff role in fake SMS mode so Playwright can sign in as staff; an admin Playwright job runs in CI.
- [x] **T5.2 Product management.** Create and edit products, variants and prices per market; switch a product on per market; bulk image upload; spreadsheet import and export. Covers ADM-1, STK-13.
  - [x] **T5.2a Product writes on the API.** `GET /admin/products` (every product, live or not, with search and paging), `GET /admin/products/:id`, `POST /admin/products`, `PATCH /admin/products/:id` (title, slug, description, category, attributes), `PUT /admin/products/:id/markets/:market` (active, free delivery, COD), `POST|PATCH|DELETE` variants with `PUT .../variants/:id/prices/:market` (price and MRP in minor units, price never above MRP); Zod on every body, catalogue or admin role, an `audit_log` row per write, and a catalogue event so search reindexes. e2e tests create a product end to end and see it appear in the shopper catalogue only once it is switched on.
  - [x] **T5.2b Product screens in the console.** Product list with search and status per market; create and edit forms for the product, its variants and prices per market, the market switches, and image upload through the presigned upload plus attach routes with drag-to-reorder; Playwright creates a product with one variant and an image and finds it on the shopper site.
  - [x] **T5.2c Spreadsheet import and export.** `GET /admin/products/export.csv` (one row per variant: SKU, product, size, colour, barcode, weight, price and MRP per market, stock on hand) and `POST /admin/products/import` (the same columns; validates every row before writing anything, reports row errors, updates prices and creates missing variants; stock changes go through the inventory service as adjustments with the import as the reason). Covers STK-13.
- [x] **T5.3 Inventory core.** `warehouses`, `stock_levels`, `stock_movements`, `stock_reservations`, and an `InventoryService` with `reserve`, `release`, `consume`, `adjust`, `receive` and `count`, all in single transactions with row locks. Covers STK-1 to STK-4. Split:
  - [x] **T5.3a Stock tables and reservations** (started early for T3.5, as allowed). The four tables, one warehouse per market seeded with demo stock, and `InventoryService.reserve`, `release`, `consume`, `receive` and `adjust`: every call locks the `stock_levels` rows, writes a `stock_movements` row in the same transaction, and `reserve` fails with a clean "just sold out" when `on_hand - reserved` is short. Covers STK-1 to STK-4.
  - [x] **T5.3b Availability and bin locations.** The catalogue and search read `inStock` from available stock (`on_hand - reserved` in the market's warehouse) instead of `true`: product cards carry `inStock`, each variant on the detail page carries `inStock`, and the web disables sold-out sizes. `GET /admin/inventory/levels` lists stock per variant in the market's warehouse (search, low-stock filter) and `PUT /admin/inventory/levels/:variantId` sets the bin location, reorder point and reorder quantity through the inventory service with an audit row; the console's Inventory screen shows and edits them. A seeded random sequence of receipts, adjustments, reservations, releases and sales against a fresh variant checks after every step that `on_hand` and `reserved` never go negative and always equal the sum of movements.
  - [x] **T5.3c Adjustments with a second approver (STK-7).** `stock_adjustments` requests with a reason from the fixed list and a note; small ones apply at once through `InventoryService.adjust`, ones above the market's approval value or unit count wait for a different admin to approve (the movement records `approved_by`) or reject. Routes under `/admin/inventory/adjustments`; the console lists pending requests and lets an admin decide.
  - [x] **T5.3d Stock counts (STK-8).** `stock_counts` and `stock_count_lines`: open a full, bin or category count, enter counted quantities, submit to see the differences, and have a different admin approve so `InventoryService.count` posts `count` movements for each difference. Routes under `/admin/inventory/counts`; the console runs a count on a tablet.
  - Acceptance: property-based tests show `on_hand` and `reserved` never go negative and always equal the sum of movements.
- [x] **T5.4 Suppliers, purchase orders and receiving.** CRUD for suppliers and POs; partial receipts by barcode scan on a tablet; over- and short-delivery recorded; weighted average cost updated. Covers STK-5, STK-6, STK-11.
  - [x] **T5.4a Suppliers and purchase orders (STK-5).** `suppliers` CRUD and `purchase_orders` with lines, numbered `PO-IN-000001` from a sequence per market; statuses draft → sent → partly_received → received, or cancelled while nothing is received. Lines and the expected date can change while draft; the total is `Σ qty × unit cost` in the market's currency. Routes under `/admin/inventory/suppliers` and `/admin/inventory/purchase-orders`; the console lists and edits both.
  - [x] **T5.4b Goods receipt by scan (STK-6, STK-11).** `goods_receipts` and `goods_receipt_lines`: a receipt against a sent or partly received PO takes lines by PO line, SKU or barcode; each goes through `InventoryService.receive` with the line's unit cost so the weighted average cost moves. Over-delivery is accepted and recorded (received above ordered); closing a PO short marks the rest as short. The console receives on a tablet: a scan field adds one unit per scan.
- [x] **T5.5 Adjustments and stock counts.** _Delivered by T5.3c and T5.3d._ Adjustments need a reason, and those above a set value need a second approver; full and cycle counts by bin or category with a variance review and approval. Covers STK-7, STK-8.
- [ ] **T5.6 Alerts and reports.** Reorder point and quantity per SKU; low-stock and out-of-stock alerts; stock on hand and value, movements, slow movers, sell-through and ageing reports. Covers STK-10, STK-12, ADM-3.
  - [x] **T5.6a Low-stock and out-of-stock alerts (STK-10).** A periodic sweep on the `inventory` queue opens one `stock_alerts` row per SKU and kind (`low` when available ≤ reorder point > 0, `out` when nothing is available) and resolves it when stock recovers; newly opened alerts go in one email per sweep to `STOCK_ALERT_EMAIL` when set. `GET /admin/inventory/alerts?status=`; the console shows open alerts on the Inventory screen. Reorder point and quantity per SKU landed in T5.3b.
  - [ ] **T5.6b Inventory reports (STK-12).** `GET /admin/reports/stock` (on hand, reserved and value at average cost per category and in total), `GET /admin/reports/movements?from&to&type` (units and value by type and day), `GET /admin/reports/slow-movers?days` (SKUs with stock and no sale in the window), `GET /admin/reports/sell-through?from&to` (sold ÷ (sold + on hand) per product) and `GET /admin/reports/ageing` (stock by age of its last receipt). Finance, warehouse and admin roles; console Reports screen gains these tabs.
  - [ ] **T5.6c Sales reports (ADM-3).** `GET /admin/reports/sales?from&to`: orders, units and revenue by day and status, returns and refunds, top products; stock value appears from T5.6b. Console tab with a date range and CSV download.
- [ ] **T5.7 Warehouse screens.** Queue of orders to pack (oldest promised date first), pick list by bin, scan-to-pack check, label and invoice print, courier handover, and returns check-in that grades each unit resellable or damaged. Covers FUL-1, STK-9.
- [ ] **T5.8 Orders and support console.** Order search by number or phone, order detail with timeline, cancel, refund and raise a return on the shopper's behalf. Covers ADM-2.
- [ ] **T5.9 CMS, coupons and fees.** Home banners, collections and placement per market with schedules; coupon and fee editors.
- [ ] **T5.10 Staff and audit.** Staff invites, role assignment, and an audit log viewer with filters.

**Gate 5:** the store's team can run a day of operations (receive stock, pack orders, handle returns and refunds) without touching the database.

## Phase 6: UAE readiness and launch (weeks 13 to 16)

- [ ] **T6.1 UAE readiness.** AED prices with VAT included, UAE address form (emirate, area, landmark), Apple Pay, UAE delivery promises and the UAE market switch, all in English.
  - Acceptance: Playwright runs every shopper journey on the AE domain; all copy comes from the `en` message file (lint rule against hard-coded strings).
- [ ] **T6.2 Content review.** Proofread all English copy, product size charts in cm and inches, and email, SMS and WhatsApp templates for both markets.
- [ ] **T6.3 Infrastructure as code.** Terraform for both regions (ap-south-1 and me-central-1): VPC, ECS Fargate, RDS Postgres multi-AZ, ElastiCache, OpenSearch, S3, CloudFront, WAF and Secrets Manager. Separate staging and production.
- [ ] **T6.4 Catalogue sync.** Catalogue changes published from the India stack to the UAE stack by event, with prices, stock and personal data kept local.
- [ ] **T6.5 Deploy pipeline.** GitHub Actions build images, run migrations and deploy to staging on merge to `main`; production deploys on a tagged release with manual approval; rollback documented.
- [ ] **T6.6 Observability.** OpenTelemetry traces, Sentry for web and API, dashboards, and alerts for error rate, p95 latency, orders per minute drop and payment failure spike.
- [ ] **T6.7 Performance.** Load test with k6 at 2 times launch traffic (see NFRs); LCP under 2.5 s on a mid-range Android profile; image and bundle budgets in CI.
- [ ] **T6.8 Security.** OWASP ASVS level 2 review, dependency and container scanning in CI, rate limits, CSP and security headers, secrets rotation, and an external penetration test with findings fixed.
- [ ] **T6.9 Legal pages and consent.** Privacy policy, terms, returns policy per market, cookie and marketing consent capture, and a data export and deletion flow tested.
- [ ] **T6.10 Launch.** Closed beta with real orders in both markets, the launch checklist in `07-production-readiness.md` completed, and go-live.

**Gate 6:** the launch checklist is complete and signed off.

## Phase 7: Mobile app (weeks 6 to 18)

Starts once Gate 2 passes and runs beside phases 3 to 6. A task that needs a later API waits for that phase's gate, as noted. The web launch at Gate 6 does not wait for this phase.

- [ ] **T7.1 Mobile app shell.** `apps/mobile` with Expo (latest SDK), Expo Router, TypeScript, `apps/mobile/AGENTS.md`, the Bazaar Pop tokens from `packages/ui`, bottom tabs (Home, Categories, Wishlist, Account) with the bag in the header, an API client that sends `X-Market` from `EXPO_PUBLIC_MARKET`, and lint plus Vitest in CI. Depends on Gate 2 and T5.1 for `packages/ui` (or create the package here if T5.1 has not landed). Covers MOB-1.
  - Acceptance: the app runs on an iOS simulator and an Android emulator; `pnpm --filter mobile lint` and `test` pass in CI; `pnpm dev:mobile` starts the dev server.
- [ ] **T7.2 Sign-in on mobile.** OTP screen with SMS auto-read on Android and the one-time-code keyboard hint on iOS; access token in memory, refresh token in `expo-secure-store`; `POST /auth/refresh` and `POST /auth/logout` accept the token in the body for `client: 'mobile'` with the same rotation and reuse detection as web; sign-out clears the device. Covers AUTH-1, AUTH-2, MOB-2.
  - Acceptance: API e2e tests cover body-token refresh and reuse revocation; a Maestro flow signs in with the fake SMS adapter.
- [ ] **T7.3 Browse on mobile.** Home, category, search with autocomplete, product with gallery and size picker, wishlist, all from the API; images cached at the card's size; guest bag kept on the device and merged at sign-in. Covers CART-2, MOB-1.
  - Acceptance: a build with `EXPO_PUBLIC_MARKET=AE` shows AED prices; the bag survives an app restart.
- [ ] **T7.4 Checkout on mobile.** Server cart, address picker with market-specific fields, delivery date, native payment sheets behind a per-market `MobilePaymentSheet` (Razorpay SDK for IN; the UAE gateway SDK with Apple Pay and Google Pay for AE), COD, order success. Depends on Gate 3. Covers CHK-1, CHK-2, MOB-3.
  - Acceptance: Maestro flows place a COD order and an online order with the fake gateway in both markets.
- [ ] **T7.5 Orders on mobile.** Order list, order detail with status timeline, cancel before dispatch, return request with photos from the camera roll. Depends on Gate 4. Covers ORD-2.
  - Acceptance: a Maestro flow cancels an order and raises a return.
- [ ] **T7.6 Push and links.** `devices` table and `GET|POST|DELETE /me/devices`; Expo push through APNs and FCM as the `push` channel of the notifications service from T4.5; tapping a notification opens the order; universal links and app links for `/p/[slug]` and `/orders/[id]`. Depends on T4.5. Covers ORD-3, MOB-4, MOB-5.
  - Acceptance: an order status change produces one push per registered device and none after sign-out; a product link opens the product screen on a device with the app installed.
- [ ] **T7.7 Release.** EAS Build profiles for staging and production per market, EAS Update for over-the-air JavaScript fixes, Sentry, icons and splash screen, store listings, privacy labels and data-safety forms, and submission to the App Store and Play Store for both markets. Covers MOB-6.
  - Acceptance: a staging build installs from an internal track; production builds are approved in both stores.

**Gate 7:** the app is approved in both stores for both markets, and a COD order and an online order have been placed from a physical iOS and a physical Android device on staging.
