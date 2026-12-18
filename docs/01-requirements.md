# 1. Technical requirements

The MVP must let a shopper in either market find a product, pay (or choose cash on delivery), track and return it, while the store’s own team manages the catalogue, stock, orders and refunds from one admin console. A mobile app for iOS and Android follows the web launch as phase 7 and uses the same API.

## 1.1 Scope

| In the MVP | Later (V1, V2) |
| --- | --- |
| Shopper web (Next.js PWA), admin console, one NestJS API; shopper mobile app (Expo, iOS and Android) in phase 7 | Video feed, AI try-on |
| India (INR, GST) and UAE (AED, 5% VAT) markets | More markets, more languages (English only at launch) |
| Phone OTP sign-in, catalogue, search, cart, checkout, orders, returns, stock | Loyalty points, referrals, gift cards, size recommendation |

## 1.2 Market rules

Every market-specific value comes from a `market` record, never from code branches. A request carries its market from the domain or a header, and all prices, taxes and partners follow from it.

| Setting | India (`IN`) | UAE (`AE`) |
| --- | --- | --- |
| Currency, minor unit | INR, paise (1/100) | AED, fils (1/100) |
| Language | English | English |
| Tax | GST per HSN code, the store’s GSTIN on every invoice | 5% VAT, prices VAT-inclusive, the store’s TRN on every invoice |
| Payments | Razorpay: UPI, cards, wallets, EMI, COD | Licensed UAE gateway (Checkout.com, Network International or Telr): cards, Apple Pay, COD |
| Logistics | Shiprocket: PIN serviceability, AWB, tracking, RTO | UAE courier aggregator (to be chosen) |
| Stock | India warehouse | UAE warehouse |
| Address | PIN code, city, state | Emirate, area, street or landmark, Makani number optional |
| Data region | AWS ap-south-1 (Mumbai) | AWS me-central-1 (UAE) |

## 1.3 Functional requirements

| ID | Requirement | Phase |
| --- | --- | --- |
| AUTH-1 | Sign in with phone OTP (6 digits, 5-minute expiry, 5 tries per hour per number); guests can browse and fill a bag | MVP |
| AUTH-2 | JWT access token (15 minutes) and rotating refresh token (30 days) in an httpOnly cookie on web | MVP |
| AUTH-3 | Role-based access: shopper, and staff roles admin, catalogue, warehouse, support, finance | MVP |
| CAT-1 | Category tree with an attribute set per category that drives filters and size charts | MVP |
| CAT-2 | Product with variants (size, colour), each a SKU with its own price, MRP and weight | MVP |
| CAT-3 | One shared catalogue; each product is switched on per market and priced in that market’s currency | MVP |
| INV-1 | Stock per SKU per warehouse; stock is reserved at order and released if payment fails | MVP |
| INV-2 | Staff adjust stock with a reason (goods received, damaged, count correction); low-stock alerts | MVP |
| SRCH-1 | Search with autocomplete, typo tolerance, synonyms for common Indian and Gulf clothing terms (kurti, abaya, kandura), facets and sort | MVP |
| CART-1 | Bag priced on the server only; coupons, delivery fee and free-delivery threshold per market | MVP |
| CART-2 | Guest bag kept in the browser and merged into the account at sign-in | MVP |
| CHK-1 | Checkout with saved addresses, serviceability check and delivery date per address | MVP |
| CHK-2 | Online payment and COD; the order is confirmed only after a verified gateway webhook or a COD choice | MVP |
| ORD-1 | Each order has one status and ships as one parcel from its market’s warehouse | MVP |
| ORD-2 | Shopper can cancel before dispatch, and return or exchange items within the policy window (7 days default) | MVP |
| ORD-3 | Order updates by SMS, WhatsApp, email and push at each status change | MVP |
| FUL-1 | Warehouse staff see a pick list, pack, print the label and hand over to the courier | MVP |
| INVC-1 | Tax invoice from the store for each order, credit note on each return | MVP |
| ADM-1 | Admin manages products, prices, images, home page content, coupons and delivery fees per market | MVP |
| ADM-2 | Support looks up orders, cancels, refunds and raises returns; every staff action is written to an audit log | MVP |
| ADM-3 | Reports: sales, orders, returns, top products, stock value per market | MVP |
| MOB-1 | Shopper mobile app for iOS and Android built with Expo; the same journeys as the web (browse, search, bag, checkout, orders, returns) through the same API | Phase 7 |
| MOB-2 | Phone OTP sign-in with SMS auto-read on Android; the refresh token is kept in the device's secure storage and sent in the request body, not a cookie | Phase 7 |
| MOB-3 | Native payment sheets: the Razorpay SDK in India; the UAE gateway SDK with Apple Pay and Google Pay in the UAE; COD in both | Phase 7 |
| MOB-4 | Push notifications for order status through Expo push (APNs and FCM); one device token per signed-in device, removed at sign-out | Phase 7 |
| MOB-5 | Universal links and app links: a shared product or order URL opens in the app when installed, otherwise on the web | Phase 7 |
| MOB-6 | Release through EAS Build and EAS Update with a store listing per market; JavaScript-only fixes ship over the air | Phase 7 |

## 1.4 Non-functional requirements

| Area | Target |
| --- | --- |
| Speed | LCP under 2.5 s on a mid-range Android over 4G; API p95 under 300 ms; search p95 under 150 ms |
| Scale | 50,000 daily users and 5,000 orders a day at launch; 10 times that by adding replicas |
| Availability | 99.9% for browse and checkout; multi-AZ database; checkout falls back to COD if a gateway is down |
| Security | OWASP ASVS level 2; no card data stored (gateway hosted fields); secrets in AWS Secrets Manager; WAF; rate limits on OTP and login; staff sign-in with 2-step verification |
| Privacy | India DPDP Act 2023 and UAE PDPL: consent records, data export and deletion, each market’s personal data kept in its own region |
| Accessibility | WCAG 2.2 AA, 44 px touch targets |
| Money | Integer minor units everywhere (already true in `packages/catalog`); currency always stored beside an amount |
| Quality | Unit and API tests in CI (Vitest today), Playwright end-to-end tests for checkout, a staging environment with seed data |
| Observability | Structured logs, traces and Sentry; alerts when orders per minute drop or payment failures spike |
| Mobile | Cold start under 2 s on a mid-range Android; 99.5% crash-free sessions; download under 40 MB |

## 1.5 Constraints and open points

- The site is English only. UAE consumer law may expect Arabic for product and contract information; the client's UAE advisors must confirm English only is acceptable.
- The tax and legal items are from general knowledge and need review by the client’s advisors in each country before launch.
- Open: the UAE payment gateway and courier partner and whether the UAE entity is mainland or free zone. Decided: UAE orders ship from the UAE warehouse, India orders from the India warehouse.
- No code existed before phase 0. The scaffold must never carry marketplace fields (`sellerId`, `resellerMargin`, "Share & earn"); task T1.1 checks this and adds a CI guard.
- The mobile app depends only on the API reaching Gate 2. A delay in the app never delays the web launch.

## 1.6 Inventory module

The store builds its own inventory system inside the API; there is no outside inventory or ERP system to connect to. It is the single source of truth for what can be sold: the shop shows a size as in stock only when the system says at least one unit is available.

**Stock model.** Stock is held per SKU per warehouse in three numbers: *on hand* (units on the shelf), *reserved* (held for orders not yet shipped) and *available* = on hand − reserved. Every change writes a movement record, so any stock figure can be traced back to the events that made it.

| ID | Requirement | Phase |
| --- | --- | --- |
| STK-1 | Stock per SKU per warehouse: on hand, reserved, available; a bin location per SKU for picking | MVP |
| STK-2 | Every change is a movement with a type, quantity, reference (order, return, receipt, count), user and time; movements are never edited or deleted, only reversed | MVP |
| STK-3 | Order placed reserves stock in the same transaction; payment failure, timeout (30 minutes) or cancellation releases it; shipping turns the reservation into a sale | MVP |
| STK-4 | Two shoppers can never buy the last unit: reservations use row locks or a version check, and checkout fails cleanly with “just sold out” | MVP |
| STK-5 | Suppliers and purchase orders: create a PO with SKUs, quantities and cost; receive it fully or partly; received goods add to on hand | MVP |
| STK-6 | Goods receipt by barcode scan on a phone or tablet, with over- and short-delivery recorded against the PO | MVP |
| STK-7 | Manual adjustment with a required reason (damaged, lost, found, sample, write-off); adjustments above a set value need a second approver | MVP |
| STK-8 | Stock counts: full or cycle count by bin or category; the system shows the difference and posts it as count adjustments once approved | MVP |
| STK-9 | Returns check-in: each returned unit is graded resellable (back to on hand) or damaged (written off) | MVP |
| STK-10 | Reorder point and reorder quantity per SKU; low-stock and out-of-stock alerts by email and in the admin console | MVP |
| STK-11 | Cost price per SKU (weighted average updated on each receipt) for stock value and margin reports | MVP |
| STK-12 | Reports: stock on hand and value per warehouse, movements by type and date, slow movers, sell-through, ageing | MVP |
| STK-13 | Bulk import and export of stock and SKUs by spreadsheet | MVP |
| STK-14 | Transfers between warehouses (for example India to UAE) with an in-transit state | V1 |
| STK-15 | Reorder suggestions from sales velocity; barcode label printing | V1 |

**Movement types.** `receipt`, `reserve`, `release`, `sale` (shipped), `return_restock`, `return_writeoff`, `adjustment`, `count`, `transfer_out`, `transfer_in`. Reserve and release change *reserved*; the rest change *on hand*.

**Shop and search.** Each stock change emits an event; the search index and product pages update within a few seconds, and a size shows “only 2 left” when available stock is at or below 3.

**API.** `GET /admin/inventory/stock`, `GET /admin/inventory/movements`, `POST /admin/inventory/adjustments`, `POST /admin/inventory/counts` and `POST /admin/inventory/counts/:id/approve`, `GET|POST /admin/suppliers`, `GET|POST /admin/purchase-orders`, `POST /admin/purchase-orders/:id/receipts`, `GET /admin/inventory/alerts`.
