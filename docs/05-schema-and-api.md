# 5. Backend schema

PostgreSQL holds all transactional data in about 40 tables, grouped by API module. Each market runs its own database with the same schema in its own region, so personal data stays in that country. The catalogue is edited once in the admin console and a sync job publishes it to both markets; prices, stock, orders and customer data stay local to each market.

```mermaid
erDiagram
  USER ||--o{ ADDRESS : has
  USER ||--o{ ORDER : places
  ORDER ||--|{ ORDER_ITEM : contains
  ORDER ||--o{ PAYMENT : "paid by"
  PAYMENT ||--o{ REFUND : "refunded by"
  ORDER ||--o{ SHIPMENT : "ships as"
  ORDER ||--o{ INVOICE : "invoiced by"
  ORDER ||--o{ RETURN : "returned via"
  RETURN ||--|{ RETURN_ITEM : lists
  ORDER_ITEM ||--o{ RETURN_ITEM : "returned in"
  VARIANT ||--o{ ORDER_ITEM : "sold as"
  PRODUCT ||--|{ VARIANT : has
  CATEGORY ||--o{ PRODUCT : groups
  VARIANT ||--o{ STOCK_LEVEL : "stocked as"
  WAREHOUSE ||--o{ STOCK_LEVEL : holds
  VARIANT ||--o{ STOCK_MOVEMENT : "moved by"
  SUPPLIER ||--o{ PURCHASE_ORDER : receives
  PURCHASE_ORDER ||--|{ PURCHASE_ORDER_LINE : contains
```

## 5.1 Rules for every table

- Primary keys are UUIDv7 (time ordered). Human-facing numbers, such as order `KP-IN-24123456`, are separate unique columns.
- Money is `bigint` in minor units (paise or fils) with the currency on the row or its market, matching `packages/catalog`.
- Orders copy what the shopper saw (title, size, price, address) into snapshot columns, so later catalogue edits never change a past order.
- Text such as category names and product titles is plain English `text`; there is no translation layer.
- Every table has `created_at` and `updated_at`; status changes on orders, shipments and returns are also written to an event table.
- Webhooks are stored once by provider and event id before they are processed, so a retried webhook is never applied twice.

## 5.2 Tables

```sql
-- market
markets (code char(2) PK, name, currency char(3), tax_kind ('gst'|'vat'),
  store_tax_id -- GSTIN or TRN, free_delivery_threshold bigint, delivery_fee bigint,
  return_window_days int, cod_available bool, cod_max_order_value bigint NULL -- cap on cash at the door,
  cod_excluded_locations jsonb -- postal prefixes or region/area names with no COD,
  stock_approval_value bigint, stock_approval_units int -- adjustments at or above either need a second approver (STK-7); 0 disables,
  fy_start_month int -- 4 in India, 1 in the UAE, active bool)

-- identity
users (id PK, phone text UNIQUE -- E.164, name, email, status, created_at)
user_roles (user_id FK, role ('shopper'|'admin'|'catalogue'|'warehouse'|'support'|'finance'),
  PRIMARY KEY (user_id, role))
refresh_tokens (id PK, user_id FK, token_hash, expires_at, revoked_at, device, client ('web'|'mobile'))
devices (id PK, user_id FK, platform ('ios'|'android'), push_token UNIQUE, app_version, last_seen_at)
addresses (id PK, user_id FK, name, phone, line1, line2, landmark, area, city,
  region -- state or emirate, postal_code NULL -- PIN, required in IN, makani NULL, lat, lng, is_default)
consents (id PK, user_id FK, purpose, policy_version, granted_at, withdrawn_at)

-- catalogue
categories (id PK, parent_id FK NULL, slug UNIQUE, name text, attribute_set jsonb, size_chart jsonb,
  hsn_code NULL, position int)
products (id PK, category_id FK, slug UNIQUE, title text, description text, attributes jsonb,
  status ('draft'|'live'|'archived'), rating_avg numeric(2,1), rating_count int, true_to_size numeric(3,2))
product_markets (product_id FK, market FK, active bool, free_delivery bool, cod_available bool,
  PRIMARY KEY (product_id, market))
product_media (id PK, product_id FK, s3_key, kind ('image'|'video'), position int, alt text)
variants (id PK, product_id FK, sku UNIQUE, size, colour, weight_g int, barcode, active bool)
variant_prices (variant_id FK, market FK, price bigint, mrp bigint, PRIMARY KEY (variant_id, market))
reviews (id PK, product_id FK, user_id FK, order_item_id FK UNIQUE, rating smallint, body,
  fit ('small'|'true'|'large'), photos jsonb, status)
wishlist_items (user_id FK, product_id FK, created_at, PRIMARY KEY (user_id, product_id))

-- inventory
warehouses (id PK, market FK, name, address jsonb, courier_pickup_code)
stock_levels (variant_id FK, warehouse_id FK, on_hand int, reserved int, bin_location,
  reorder_point int, reorder_qty int, avg_cost bigint, version int -- optimistic lock,
  PRIMARY KEY (variant_id, warehouse_id), CHECK (reserved <= on_hand AND on_hand >= 0))
stock_movements (id PK, variant_id FK, warehouse_id FK, type ('receipt'|'reserve'|'release'|'sale'|
  'return_restock'|'return_writeoff'|'adjustment'|'count'|'transfer_out'|'transfer_in'),
  qty int, unit_cost bigint NULL, reason NULL, ref_type, ref_id, actor_id FK, approved_by FK NULL, at)
stock_reservations (id PK, order_id FK, variant_id FK, warehouse_id FK, qty int,
  status ('held'|'released'|'consumed'), expires_at)
suppliers (id PK, market FK, name, contact jsonb -- {person?, email?, phone?, address?}, tax_id NULL, currency, active bool, created_at, updated_at)
purchase_orders (id PK, number UNIQUE -- PO-IN-000001 from a sequence per market, supplier_id FK, warehouse_id FK,
  status ('draft'|'sent'|'partly_received'|'received'|'cancelled'), expected_at date NULL, note NULL, total_cost bigint -- Σ qty_ordered × unit_cost, created_by FK, created_at, updated_at)
purchase_order_lines (id PK, purchase_order_id FK, variant_id FK, qty_ordered int, qty_received int -- may exceed ordered, unit_cost bigint, position int)
  -- purchase_orders also carries closed_short bool: closed with less than ordered; the shortfall is ordered − received per line
goods_receipts (id PK, purchase_order_id FK, received_by FK, received_at, note NULL)
goods_receipt_lines (receipt_id FK, po_line_id FK, qty int, PRIMARY KEY (receipt_id, po_line_id))
stock_adjustments (id PK, warehouse_id FK, variant_id FK, delta int, reason ('damaged'|'lost'|'found'|'sample'|'write_off'|'count_correction'|'other'),
  note NULL, value bigint -- |delta| × avg cost when requested, status ('applied'|'pending'|'approved'|'rejected'),
  requested_by FK, decided_by FK NULL, decision_note NULL, created_at, decided_at NULL)
stock_alerts (id PK, warehouse_id FK, variant_id FK, kind ('low'|'out'), available int -- when opened, opened_at, emailed_at NULL, resolved_at NULL;
  one open row per warehouse, variant and kind)
stock_counts (id PK, warehouse_id FK, scope jsonb -- {kind:'full'} | {kind:'bin', bin} | {kind:'category', categoryId},
  status ('open'|'submitted'|'approved'|'cancelled'), created_by FK, submitted_by FK NULL, approved_by FK NULL, created_at, submitted_at NULL, approved_at NULL)
stock_count_lines (count_id FK, variant_id FK, expected int -- on hand when opened, counted int NULL, counted_by FK NULL, PRIMARY KEY (count_id, variant_id))

-- cart and promotions
carts (id PK, user_id FK NULL, coupon_code NULL, updated_at) -- hot copy in Redis
cart_items (cart_id FK, variant_id FK, quantity smallint, PRIMARY KEY (cart_id, variant_id))
coupons (id PK, market FK, code, kind ('flat'|'percent'), value bigint, max_discount bigint NULL,
  min_order bigint, starts_at, ends_at, usage_limit int, per_user_limit int, UNIQUE (market, code))
coupon_redemptions (coupon_id FK, user_id FK, order_id FK, PRIMARY KEY (coupon_id, order_id))

-- orders and payments
orders (id PK, number UNIQUE, user_id FK, market FK, warehouse_id FK, currency, address_snapshot jsonb,
  status ('pending_payment'|'placed'|'packed'|'shipped'|'delivered'|'cancelled'|'rto'|'return_requested'|'closed'),
  payment_method ('online'|'cod'), total_mrp, product_discount, coupon_discount, delivery_fee,
  tax_total, total bigint, coupon_code NULL, placed_at)
order_items (id PK, order_id FK, variant_id FK, title_snapshot, size, colour, quantity,
  unit_price, unit_mrp, tax_rate_bp, tax_amount)
order_events (id PK, order_id FK, from_status, to_status, actor_id, reason, at)
payments (id PK, order_id FK, provider ('razorpay'|'uae_gateway'|'cod'), provider_order_id,
  provider_payment_id, method, amount bigint, currency, status ('created'|'authorized'|'captured'|'failed'), raw jsonb)
refunds (id PK, order_id FK, return_id FK NULL, payment_id FK NULL, amount bigint, currency,
  method ('original'|'bank'|'wallet'), status ('pending'|'processing'|'refunded'|'failed'), provider_refund_id,
  payout_details jsonb NULL -- bank or wallet account the shopper gave, payout_reference, completed_at, reason)
catalogue_sync_state (product_id PK FK, event_id, emitted_at, applied_at)  -- last envelope applied on a target stack (T6.4a)
webhook_events (id PK, provider, event_id, payload jsonb, received_at, processed_at,
  UNIQUE (provider, event_id))

-- fulfilment and returns
shipments (id PK, order_id FK, kind ('forward'|'return'), courier, awb UNIQUE, label_s3_key,
  status, promised_by date, handover_id FK NULL, shipped_at, delivered_at)
courier_handovers (id PK, warehouse_id FK, courier, parcel_count, handed_by FK users, handed_at)
  -- one manifest per courier pickup; the order stays packed until the courier's first scan
shipment_events (id PK, shipment_id FK, status, location, at, raw jsonb)
returns (id PK, order_id FK, kind ('return'|'exchange'), reason, note, photos jsonb -- private storage keys,
  status ('requested'|'approved'|'picked_up'|'received'|'refunded'|'rejected'), pickup_shipment_id FK NULL,
  decision_note, exchange_order_id FK NULL -- the zero-total replacement order, requested_at, resolved_at)
return_items (return_id FK, order_item_id FK, quantity, condition NULL ('good'|'damaged'),
  replacement_variant_id FK NULL -- exchanges, PRIMARY KEY (return_id, order_item_id))

-- finance
invoices (id PK, order_id FK, return_id FK NULL, kind ('invoice'|'credit_note'), number UNIQUE -- IN/26-27/000001,
  totals jsonb, pdf_s3_key, issued_at, one 'invoice' per order)
invoice_counters (market FK, fy_label, next int, PRIMARY KEY (market, fy_label)) -- gapless numbering per financial year

-- platform
cms_blocks (id PK, market FK, placement ('hero'|'collection'), payload jsonb -- {eyebrow,title,cta,href} | {title,href,productIds},
  starts_at, ends_at, position, created_at, updated_at) -- live when now is inside the schedule
notifications (id PK, user_id FK, order_id FK, channel ('sms'|'whatsapp'|'email'|'push'), template, payload jsonb,
  status ('queued'|'sent'|'failed'|'skipped'), attempts, last_error, created_at, sent_at)
  -- one row per channel per order status change; the destination is read from the user at send time, never stored
audit_log (id PK, actor_id FK, action, entity, entity_id, before jsonb, after jsonb, ip, at)
```

## 5.3 Outside Postgres

| Store | What it holds |
| --- | --- |
| Redis | OTP challenges (5-minute TTL), rate-limit counters, hot carts, BullMQ job queues |
| OpenSearch | One `products` index per market: title and attributes, price, size, colour, rating, stock flag; fed by catalogue events |
| S3 and CloudFront | Product media, KYC documents (private bucket), labels and invoice PDFs |

## 5.4 Key indexes and constraints

- `products (category_id, status)` and `product_markets (market, active)` for listings.
- `orders (status, placed_at)` for the warehouse queue; `orders (user_id, placed_at desc)` for order history.
- Stock is reserved in `stock_levels` in the same transaction that creates the order, and released if payment fails or times out; every change also writes a `stock_movements` row.
- Partial unique index so a user has at most one default address.

## 5.5 API surface

REST under `/v1`, with Zod validation as in the current controllers. Admin routes sit under `/admin` and need a staff role. The web app sends the refresh token as an httpOnly cookie; the mobile app sends it in the body of `POST /auth/refresh` and `POST /auth/logout`, and the row's `client` column records which.

| Area | Endpoints |
| --- | --- |
| Market (T6.1a) | `GET /market`: the request market's rules for shoppers (currency, dial code, address rules, delivery fee and free-delivery threshold, delivery days, return window, COD switch and cap, online payment methods); fees come from the `markets` row the console edits, the rest from the shared config |
| Catalogue sync (T6.4a) | `POST /sync/catalogue`: the source stack posts one signed envelope per changed product (category, product, media rows, variants; never prices, market switches, stock, ratings or people). Verified with `X-Sync-Signature` (HMAC-SHA256 of the body with `CATALOGUE_SYNC_SECRET`), stored in `webhook_events` as provider `catalogue_sync`, applied in one transaction and recorded in `catalogue_sync_state`; answers `{ received, duplicate, applied }`, 401 on a bad signature, 404 on a stack that is not the target. After applying, the target copies the image objects the envelope names into its own bucket (T6.4b), and its console writes to shared fields (`POST/PATCH /admin/products`, variants, media, sheet import) answer 409 `reason: catalogue_managed_elsewhere`; market switches and prices stay open. `GET /admin/market` (admin, catalogue) carries `catalogueSync` so the console knows. |
| Catalogue (phase 0) | `GET /categories`, `GET /products`, `GET /products/:slug`, `GET /home` (T5.9a: the market's live hero banners in position order and its collections hydrated to product cards, only products sold here). Cards carry `inStock` and each variant on the detail page carries `inStock`, both from `on_hand - reserved` in the market's warehouse (T5.3b); the search index's `inStock` is refreshed when staff change stock and on every full reindex |
| Cart (phase 0) | `POST /cart/price`; phase 3 adds (signed in): `GET /cart`, `PUT /cart/items/:variantId`, `PUT /cart/coupon`, `POST /cart/merge` |
| Auth | `POST /auth/otp`, `POST /auth/verify`, `POST /auth/refresh`, `POST /auth/logout` |
| Account | `GET /me`, `GET\|POST\|PATCH\|DELETE /me/addresses`, `GET\|PUT /me/wishlist`, `GET\|PUT /me/consents` (purpose `marketing` or `analytics`, `granted`; grants are stamped with the market's privacy policy version, T6.9a), `POST /me/data-export`, `DELETE /me`, `GET\|POST\|DELETE /me/devices` |
| Checkout | `GET /serviceability?postal=` (or `?region=` in a market without postal codes), `POST /orders` (from the account cart; needs an `Idempotency-Key` header, same key returns the same order; 422 with `code` `empty_cart`, `not_serviceable`, `cod_unavailable` or `sold_out`), `POST /orders/:id/pay` (opens the gateway order once; returns the public client parameters), `POST /webhooks/:provider` (signature over the raw body; stored in `webhook_events` before use, so a replay answers `duplicate: true`; a capture places the order only when amount and currency match). An online order also queues a BullMQ `payments` job that cancels it and releases its stock if it is still `pending_payment` after 30 minutes |
| Orders | `GET /orders`, `GET /orders/:id`, `GET /orders/:id/invoice` (and `/invoice.pdf`, streamed to the owner), `GET /orders/:id/credit-notes` (and `/credit-notes/:noteId.pdf`), `POST /orders/:id/cancel` (while `placed` or `packed`: stock released, a booked parcel withdrawn from the courier, a captured payment gets a `pending` refund to the original method; 409 once dispatched), `POST /orders/:id/returns/photos` (raw image bytes to private storage, answers the key), `POST /orders/:id/returns` (a delivered order within `return_window_days` of the delivery scan; items never above what is left to return; 422 `return_window_closed`, `nothing_to_return`, `replacement_required`, `replacement_invalid`, `replacement_sold_out`, `photo_invalid`; the order moves to `return_requested`). `POST /orders/:id/refunds/:refundId/payout` (bank or wallet details for a cash-order refund). `OrderView` carries `canCancel`, `shipment`, `refunds` (with `needsPayoutDetails`), `returns`, `canReturn` and `returnableUntil` so clients never work these out; each item carries `productSlug` so a client can offer sibling sizes for an exchange. Dev only (`COURIER_MODE=fake`): `POST /dev/orders/:id/deliver` walks a placed order to delivered with the fake courier for browser tests; dev only (`SMS_MODE=fake`): `POST /dev/staff {phone, role}` grants a staff role so the console's browser tests can sign in |
| Support | `GET /admin/orders?q&status&page&pageSize` (T5.8; newest first; a `q` that reads as a phone number in any format matches the shopper's phone or the delivery address, anything else the start of the order number), `GET /admin/orders/:id` (the shopper's order view plus `customer` and `events`, the full timeline), `POST /admin/orders/:id/refunds` with `amount` and `reason` (a goodwill refund through the refunds service: to the original payment when captured, otherwise to the shopper's bank; 409 `amount_exceeds_order` past the order total; audit row), `POST /admin/orders/:id/returns` (the shopper's return request body without photos, raised by support with an audit row), `POST /admin/orders/:id/cancel` (support or admin, reason required, audit row); `GET /admin/returns?status=` and `GET /admin/returns/:id` for the request market (support, warehouse, admin), `GET /admin/returns/:id/photos/:n` streams a shopper's photo, `POST /admin/returns/:id/approve` (books the reverse pickup as a `return` shipment; its scans move the return to `picked_up`), `POST /admin/returns/:id/reject` (note required; the order closes when nothing else is open) |
| Notifications (internal) | No routes. Every order status change (creation included) writes `notifications` rows in the same transaction through an `OrdersService` transition listener; the `notifications` BullMQ queue renders the `notify.<status>.title|body` templates from the `en` message file and sends by SMS (`SmsProvider`), WhatsApp (`WhatsAppProvider`: MSG91 for IN, UAE gateway for AE), email (`EmailProvider`: JSON API in the market's region) and push (`PushProvider`: fake until T7.6). Six attempts with exponential backoff, then `failed`; a two-minute sweep re-queues rows lost to a restart. Silent statuses: `pending_payment`, `closed` |
| Finance | `GET /admin/refunds?status=` (finance, support, admin; payout details appear here only, and support sees them masked to the last four characters), `POST /admin/refunds/:id/complete` (finance or admin records the bank reference for a bank or wallet refund; audit row), `GET /admin/reports/refunds?from&to` (reconciliation: counts and amounts by status and method, with the rows). Refunds to the original payment go to the gateway from the `refunds` BullMQ queue (`PaymentProvider.refund`) and complete on its `refund.processed` or `refund.failed` webhook; a 15-minute sweep retries any left pending. Prepaid cancellations and RTO parcels are refunded without being asked |
| Warehouse | `GET /admin/warehouse/queue` (placed orders, oldest promised date first), `GET /admin/orders/:id/pick-list` (the order's lines with SKU, barcode, quantity and bin location in the market's warehouse, sorted by bin; T5.7a), `POST /admin/orders/:id/pack` (books the courier, stores the label, order to `packed`, audit row; an optional `scanned` list of barcodes or SKUs must match the lines exactly or the answer is 409 `reason: 'scan_mismatch'` with `missing` and `unexpected`), `GET /admin/orders/:id/label.pdf`, `GET /admin/orders/:id/invoice.pdf` (the invoice for the parcel, staff in the order's market), `GET /admin/warehouse/handover` (packed forward parcels not yet handed over, with the cash to collect), `POST /admin/warehouse/handover` with `shipmentIds` (one courier per manifest; writes `courier_handovers`, stamps each parcel, audit row; 409 `not_awaiting_handover` if any parcel is not packed and waiting) and `GET /admin/warehouse/handovers/:id` for printing (T5.7b), `POST /admin/returns/:id/receive` (condition of every item: good goes back on the shelf, damaged is received and written off, both through the inventory service; then the return settles in the same transaction: a credit note numbered `IN/CN/26-27/000001` for the good units, plus a `pending` refund for a return or a zero-total replacement order under the `EXCHANGE` code for an exchange, with the original order closed when nothing is open; all-damaged parcels reject the return). A nightly BullMQ job (`orders` queue, 21:00 UTC) closes delivered orders whose return window has ended. Courier tracking callbacks arrive at `POST /webhooks/courier/:provider` (verified, stored in `webhook_events`, appended to `shipment_events`; the first moving scan takes the order to `shipped` and sells its reservations, then `delivered` or `rto`) |
| Admin (inventory, T5.3b) | `GET /admin/inventory/levels?q&low&page&pageSize` (every variant with on hand, reserved, available, bin, reorder point and quantity, average cost and a `low` flag for the market's warehouse) and `PUT /admin/inventory/levels/:variantId {binLocation?, reorderPoint?, reorderQty?}` through the inventory service with an `audit_log` row. Warehouse or admin role. Adjustments (T5.3c, STK-7): `POST /admin/inventory/adjustments {variantId, delta, reason, note?}` applies at once below the market's `stock_approval_value` and `stock_approval_units`, otherwise answers `status: 'pending'`; `GET /admin/inventory/adjustments?status=`; `POST /admin/inventory/adjustments/:id/approve` and `/reject {note}` (admin only, never the requester; approval writes the `adjustment` movement with `approved_by`). Counts (T5.3d, STK-8): `POST /admin/inventory/counts {scope}` opens a count with a line per SKU in scope, `GET /admin/inventory/counts?status=`, `GET /admin/inventory/counts/:id`, `PUT /admin/inventory/counts/:id/lines {lines:[{variantId, counted}]}` while open, `POST .../submit {uncountedAsExpected?}` freezes the figures, `POST .../approve` (admin; never the opener, a counter or the submitter) posts a `count` movement per difference against the current on hand, `POST .../cancel`. Purchasing (T5.4a, STK-5): `GET /admin/inventory/suppliers?all=true`, `GET|PATCH /admin/inventory/suppliers/:id`, `POST /admin/inventory/suppliers {name, contact?, taxId?, active?}` (currency follows the market); `GET /admin/inventory/purchase-orders?status=`, `GET /admin/inventory/purchase-orders/:id`, `POST /admin/inventory/purchase-orders {supplierId, expectedAt?, note?, lines:[{variantId, qtyOrdered, unitCost}]}` (server totals the lines), `PATCH .../:id` (draft only; lines replaced as a whole), `POST .../:id/send`, `POST .../:id/cancel` (draft or sent only). Receiving (T5.4b, STK-6, STK-11): `POST /admin/inventory/purchase-orders/:id/receipts {lines:[{poLineId|barcode|sku, qty}], note?}` on a sent or partly received order; each line goes through `InventoryService.receive` at the PO line's unit cost (weighted average cost moves; movement `ref_type: 'goods_receipt'`), `qty_received` may exceed `qty_ordered`, and the order becomes `partly_received` or `received`; 400 `reason: 'not_on_order'` for a code not on the order. `GET .../:id/receipts`; `POST .../:id/close {note}` closes a partly received order short (`closed_short`, `unitsShort` in the view). Every write leaves an `audit_log` row. Alerts (T5.6a, STK-10): `GET /admin/inventory/alerts?status=open|resolved`; a sweep on the `inventory` BullMQ queue (every five minutes, per active market) opens `low` when available ≤ reorder point > 0 and `out` when nothing is available, resolves alerts whose cause has gone, and mails the newly opened ones in one digest to `STOCK_ALERT_EMAIL` when it is set |
| Admin (staff and audit, T5.10, ADM-2) | Admin role. `GET /admin/staff` (everyone with a console role), `POST /admin/staff/invites` (phone in any local format, optional name, one or more staff roles; the account is created if needed, roles are added, and an SMS with the console link goes out), `PATCH /admin/staff/:id/roles` (replaces the staff roles, `[]` removes console access; 409 `cannot_demote_self`; every refresh token of the person is revoked so the new roles apply at their next sign-in, within the access token's 15 minutes), `GET /admin/audit?entity&entityId&action&actorId&from&to&page&pageSize` (newest first; actor name and phone masked to the last four digits; before and after; plus the entity names seen, for the filter) |
| Admin (coupons and fees, T5.9b, ADM-1) | Admin role. `GET /admin/coupons` (the market's coupons with redemption counts), `POST /admin/coupons` (code is upper-cased and unique per market, 409 `code_taken`; a percent coupon's value is at most 100), `PATCH /admin/coupons/:id` (terms, schedule, limits, `active`); `GET /admin/market` and `PATCH /admin/market` (delivery fee, free-delivery threshold, return window, COD switch, cap and excluded locations, delivery days). Every write lands an audit row; the market row is cached per process for a minute and the cache is dropped on change |
| Admin (CMS, T5.9a, ADM-1) | Catalogue and admin roles. `GET /admin/cms` (every block of the market with `live`), `POST /admin/cms` (placement, payload checked against the placement, optional schedule and position), `PATCH /admin/cms/:id`, `DELETE /admin/cms/:id`, `PUT /admin/cms/order` (`placement`, `ids` in display order); each write lands an audit row |
| Admin (reports, T5.6b, STK-12) | Finance, warehouse and admin roles, for the request market's warehouse. `GET /admin/reports/stock` (SKUs, on hand, reserved, available and value at weighted average cost, in total and per category), `GET /admin/reports/movements?from&to&type` (count, absolute units and value by movement type and UTC day; receipts valued at their unit cost, the rest at average cost; last 30 days by default), `GET /admin/reports/slow-movers?days=60` (SKUs with stock and no `sale` movement in the window, biggest value first), `GET /admin/reports/sell-through?from&to` (units on placed, non-cancelled orders in the window against on hand, per product, in basis points), `GET /admin/reports/ageing` (stock by age of its last receipt in 0-30, 31-60, 61-90 and 90+ day buckets, oldest SKUs listed). Sales (T5.6c, ADM-3; finance and admin only): `GET /admin/reports/sales?from&to` (orders placed in the window by `placed_at`, any status but pending payment: orders, units, revenue, discounts, delivery and tax by day with cancellations shown beside them, by status and payment method, top products by units, returns requested and refunds created in the window) and `GET /admin/reports/sales.csv?from&to` (the by-day table, money in minor units) |
| Admin (products, T5.2a) | `GET /admin/products?q&status&category&page&pageSize` (every product, live or not; `q` matches title, slug or SKU), `GET /admin/products/:id`, `POST /admin/products`, `PATCH /admin/products/:id`, `PUT /admin/products/:id/markets/:market` (active, free delivery, COD), `POST /admin/products/:id/variants`, `PATCH|DELETE /admin/products/:id/variants/:variantId` (a sold variant cannot be deleted, only switched off), `PUT .../variants/:variantId/prices/:market` (minor units, price ≤ MRP), `PUT /admin/products/:id/media/order {ids}` (every image once, in display order). Sheets (STK-13): `GET /admin/products/export.csv` (one row per variant: `sku, product_slug, product_title, size, colour, barcode, weight_g, active, price_<market>, mrp_<market>…, stock_on_hand` in the request market's warehouse) and `POST /admin/products/import` (`text/csv` body, same columns, `?dryRun=true` to validate only; every row is checked first and a 400 lists `errors[{row, column, message}]` with nothing written; existing SKUs are updated, new SKUs need `product_slug`, `size` and `colour`; stock differences become inventory adjustments with reason `import`). Catalogue or admin role; one `audit_log` row per write; each write raises a catalogue event so search reindexes. Switching a product on for shoppers (status `live` with a market active) is refused with 409 until it has an image and an active variant priced in that market |
| Admin | `/admin/products`, `/admin/inventory/*`, `/admin/orders`, `/admin/warehouse/queue`, `/admin/returns`, `/admin/refunds`, `/admin/cms`, `/admin/coupons`, `/admin/reports`, `/admin/staff`, `/admin/audit` |
| Health (phase 0) | `GET /health` |
