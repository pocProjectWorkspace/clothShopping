# 2. Implementation plan

The MVP ships in 16 weeks in six phases, plus a seventh for the mobile app that runs beside phases 3 to 6. No code exists at the start, so phase 0 scaffolds the pnpm monorepo the later phases assume: the shopper web app (Next.js 16), a NestJS 12 API serving the catalogue from demo data, and a shared `packages/catalog` with paise pricing and tests.

```mermaid
gantt
  title MVP roadmap (16 weeks)
  dateFormat  X
  axisFormat  W%s
  section Build
  0. Scaffold                    :p0, 1, 1w
  1. Foundations                 :p1, 1, 2w
  2. Identity and catalogue      :p2, 3, 3w
  3. Cart, checkout, payments    :p3, 6, 3w
  4. Fulfilment and returns      :p4, 9, 3w
  5. Admin and inventory         :p5, 10, 4w
  6. UAE readiness and launch    :p6, 13, 4w
  7. Mobile app                  :p7, 6, 13w
```
Phases by week: 0 (wk 1), 1 (wk 1-2), 2 (wk 3-5), 3 (wk 6-8), 4 (wk 9-11), 5 (wk 10-13), 6 (wk 13-16), 7 (wk 6-18).

Each phase ends when its flows pass end to end on staging; phases 4 to 6 overlap so the warehouse and admin tools are ready before beta. Phase 7 starts once Gate 2 passes and runs beside phases 3 to 6; the web launch at the end of phase 6 does not wait for it.

## 2.1 Architecture

One NestJS modular monolith serves every app. Modules own their tables and talk through service interfaces and domain events, so Search, Orders or Payments can move into their own services later without a rewrite. Each market is deployed in its own AWS region from the same build.

```mermaid
flowchart TB
  subgraph Clients
    W[Shopper web<br/>Next.js PWA]
    WH[Warehouse screens<br/>pick, pack, label]
    A[Admin console<br/>Next.js]
    MO[Mobile app<br/>Expo, phase 7]
  end
  CDN[CloudFront CDN, WAF, load balancer]
  subgraph API[NestJS API - modular monolith]
    ID[Identity] --- MK[Market] --- CA[Catalogue] --- SE[Search] --- CT[Cart] --- OR[Orders]
    PA[Payments] --- FU[Fulfilment] --- IN[Inventory] --- RE[Returns] --- CM[CMS] --- NO[Notifications]
  end
  subgraph Data[Data stores]
    PG[(PostgreSQL)]
    RD[(Redis + BullMQ)]
    OS[(OpenSearch)]
    S3[(S3)]
  end
  subgraph Partners[Partners per market]
    PAY[Razorpay / UAE gateway]
    SHIP[Shiprocket / UAE courier]
    MSG[SMS, WhatsApp, push]
  end
  W & WH & A & MO --> CDN --> API
  API --> Data
  API <-->|API calls, webhooks| Partners
```
One copy of this stack per market: AWS ap-south-1 for India, me-central-1 for the UAE.

Payment and courier partners sit behind `PaymentProvider` and `CourierProvider` interfaces, so each market plugs in its own partner without touching order logic.

## 2.2 Work by phase

0. **Scaffold (week 1).** pnpm monorepo, `packages/catalog` with demo data and pricing tests, NestJS API serving the catalogue and cart pricing from demo data, Next.js 16 shopper app with the home, category, search, product, wishlist and bag screens, CI running lint, tests and build.
1. **Foundations (weeks 1 to 2).** Postgres with Drizzle ORM and migrations behind the `CatalogueRepository`; a CI guard that no marketplace fields (`sellerId`, `resellerMargin`, "Share & earn") ever appear; seed data; `market` module and request market resolution; Terraform for staging; CI running lint, unit and e2e tests.
2. **Identity and catalogue (weeks 3 to 5).** Phone OTP through MSG91 (India) and a UAE SMS provider; users, staff roles, addresses; catalogue and variants in Postgres with per-market prices; OpenSearch index fed by catalogue events; S3 and CloudFront image pipeline; web app reads from the API instead of demo data.
3. **Cart, checkout and payments (weeks 6 to 8).** Server cart in Redis with Postgres backup and guest-bag merge; coupons and fee rules per market; Razorpay and the UAE gateway behind one `PaymentProvider` interface; COD; order creation with stock reservation; tax invoices.
4. **Fulfilment and returns (weeks 9 to 11).** Pick, pack and label in the warehouse; Shiprocket and UAE courier behind a `CourierProvider` interface; tracking webhooks; cancel, return and exchange flows; refunds; notifications by SMS, WhatsApp, email and push.
5. **Admin and inventory (weeks 10 to 13).** Product and price editor, bulk image upload, the inventory module (stock, suppliers, purchase orders, receiving, counts, adjustments, alerts), home page content, coupons, order and refund console, reports, staff roles, audit log.
6. **UAE readiness and launch (weeks 13 to 16).** AED formatting, UAE address format and legal pages; me-central-1 stack; load test at 2 times launch traffic; security review and penetration test; closed beta, then launch.
7. **Mobile app (weeks 6 to 18).** `apps/mobile` with Expo and Expo Router sharing `packages/catalog` and `packages/ui`; OTP sign-in with the refresh token in secure storage; browse, bag and checkout with native payment sheets per market; orders, cancel and returns; push notifications and universal links; EAS Build and EAS Update, store listings and submission in both markets.

## 2.3 Team and ways of working

- About 8 people: a product designer, 2 frontend, 2 backend, 1 mobile engineer from week 6, 1 QA and a part-time DevOps engineer.
- Two-week sprints, a demo to the client at the end of each, and a staging build on every merge to `main`.
- Each phase ends at a gate: its flows pass end to end on staging before the next phase starts its dependent work.

## 2.4 Main risks

| Risk | Effect | Fallback |
| --- | --- | --- |
| UAE gateway or courier contract is late | UAE launch slips | Launch India first; UAE follows when partners sign |
| Stock in the site drifts from the warehouse shelf | Orders for items that are not there | Barcode scanning at receipt and packing, weekly cycle counts for fast movers, and approval for large adjustments |
| Search quality for local clothing terms | Low conversion | Synonym lists curated by the team, tuned weekly from search logs |
| COD fraud and fake returns | Losses on returns and RTO | COD limits per user and PIN; risk scoring in V1 |
| App store review rejects or delays a release | Mobile launch slips | The web app is a PWA, so shoppers are never blocked; fix and resubmit; JavaScript-only fixes go out through EAS Update |
