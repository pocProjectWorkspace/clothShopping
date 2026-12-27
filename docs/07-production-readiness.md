# 7. Production readiness

What "production standard" means for this project, and the checklist that must be complete before launch.

## 7.1 Environments

| Environment | Purpose | Data | Deploys |
| --- | --- | --- | --- |
| Local | Development | Seed data in Docker | `pnpm dev:*` |
| CI | Tests on every pull request | Throwaway Postgres and Redis | GitHub Actions |
| Staging (per market) | Client demos, end-to-end tests, partner sandboxes | Seed data, sandbox payments and couriers | Every merge to `main` |
| Production (per market) | Live store: `IN` in ap-south-1, `AE` in me-central-1 | Real data, never copied to other environments | Tagged release with manual approval |
| Mobile (per market) | Internal-track builds point at staging; store builds point at production | Same as the API they call | EAS Build on a tag; EAS Update to staging on merge to `main` |

The AWS stacks are described in Terraform under `infra/` (one root module per market and environment, see `infra/README.md`). Deploys run from GitHub Actions: `deploy-staging.yml` after every green CI run on `main`, `deploy-production.yml` on a `v*` tag behind the production environments' required reviewers. `docs/08-runbook.md` has the steps, the rollback and the incident notes.

## 7.2 Configuration

All configuration comes from environment variables, validated at start-up (task T1.3). Secrets live in AWS Secrets Manager and never in the repository. Each app keeps a `.env.example`.

| Variable | Used by | Notes |
| --- | --- | --- |
| `DATABASE_URL` | api | Postgres connection |
| `REDIS_URL`, `QUEUE_PREFIX` | api | Cache, OTP, and the BullMQ queues (workers run inside the API process). `QUEUE_PREFIX` (default `bull`) keeps one Redis shareable between environments |
| `OPENSEARCH_URL` | api | Search |
| `MARKET_DEFAULT` | api | `IN` or `AE` for this deployment |
| `CATALOGUE_SYNC_ROLE`, `CATALOGUE_SYNC_SECRET`, `CATALOGUE_SYNC_TARGET_URL`, `CATALOGUE_SYNC_MEDIA_ORIGIN` | api | `source` on the India stack, `target` on the UAE stack (T6.4). The secret signs every envelope and is the same on both; the source posts to the target API's URL; the target copies image objects only from the source CDN origin |
| `JWT_SECRET`, `JWT_REFRESH_SECRET`, `TOTP_SECRET_KEY` | api | Rotated every 90 days. Each accepts `new,old` while a rotation completes (see `docs/08-runbook.md`, Rotating secrets) |
| `S3_BUCKET_MEDIA`, `S3_BUCKET_PRIVATE`, `CDN_URL` | api, web | Images through the CDN; invoices and labels in the private bucket, streamed by the API to their owner |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | api (IN) | Payments |
| `PAYMENT_MODE` | api | `live` in production; `fake` never calls a gateway and accepts signed test webhooks at `/webhooks/fake` |
| `UAE_GATEWAY_URL`, `UAE_GATEWAY_API_KEY`, `UAE_GATEWAY_WEBHOOK_SECRET` | api (AE) | Depends on the chosen gateway; the adapter speaks a plain hosted-checkout API until then |
| `COURIER_MODE` | api | `live` in production; `fake` answers from a rule in tests and development |
| `SHIPROCKET_EMAIL`, `SHIPROCKET_PASSWORD`, `SHIPROCKET_PICKUP_POSTCODE`, `SHIPROCKET_PICKUP_LOCATION`, `SHIPROCKET_WEBHOOK_TOKEN` | api (IN) | Courier; the pickup postcode and location nickname are the India warehouse as registered with Shiprocket; the webhook token is set on the tracking webhook in the Shiprocket panel and checked on every callback |
| `UAE_COURIER_URL`, `UAE_COURIER_API_KEY`, `UAE_COURIER_WEBHOOK_SECRET` | api (AE) | Depends on the chosen courier; the secret signs its tracking callbacks |
| `MSG91_AUTH_KEY`, `UAE_SMS_*`, `WHATSAPP_MODE`, `MSG91_WHATSAPP_NUMBER`, `MSG91_WHATSAPP_TEMPLATE`, `UAE_WHATSAPP_URL`, `UAE_WHATSAPP_API_KEY`, `EMAIL_MODE`, `EMAIL_API_URL`, `EMAIL_API_KEY`, `EMAIL_FROM`, `PUSH_MODE`, `WEB_URL`, `ADMIN_URL`, `FCM_*` | api | Notifications (ORD-3). `*_MODE` must be `live` in production (`PUSH_MODE=off` until T7.6); `WEB_URL` is the public origin used in message links and `ADMIN_URL` the console origin sent in staff invites |
| `SENTRY_DSN`, `OTEL_EXPORTER_OTLP_ENDPOINT` | api | Unhandled errors to Sentry (personal data redacted before sending); traces over OTLP to the collector sidecar, tagged with the environment and market. Both off when unset |
| `NEXT_PUBLIC_SENTRY_DSN` | web, admin | Browser and server errors to Sentry; compiled into the image, off when unset |
| `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_MARKET`, `NEXT_PUBLIC_SITE_URL_IN`, `NEXT_PUBLIC_SITE_URL_AE` | web, admin | Public values only. The site URLs feed the market switch (web). The console also needs its origin in the API's `CORS_ORIGINS` |
| `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_MARKET` | mobile | Public values only, set per EAS build profile |
| `EXPO_TOKEN`, `APNS_*` | CI, api | EAS Build and Update; Apple push. Android push uses `FCM_*` above |

## 7.3 Quality bar

- Unit tests for domain logic (pricing, tax, state machines, inventory) with at least 90% line coverage on those modules.
- API e2e tests for every endpoint, including auth and error cases.
- Playwright tests for the main journeys in both markets: browse, sign in, COD order, online order, cancel, return; and in the admin console: receive stock, pack an order, check in a return.
- Maestro flows for the mobile app in both markets: sign in, COD order, online order, cancel, return.
- Accessibility checks with axe in Playwright on every shopper screen (WCAG 2.2 AA).
- Lint and type checks with no warnings allowed in CI.

## 7.4 Security

- OWASP ASVS level 2 controls; no card data touches our servers (gateway-hosted fields).
- Zod validation on every input; parameterised queries only (Drizzle).
- Rate limits on OTP, sign-in, checkout (`RATE_LIMIT_CHECKOUT_PER_MINUTE` per shopper) and search (`RATE_LIMIT_SEARCH_PER_MINUTE` per client address); WAF and bot protection on CloudFront.
- Staff accounts use 2-step verification; least-privilege roles; every staff write is audited.
- Security headers (CSP, HSTS, frame-ancestors none, referrer policy): set by the API in `apps/api/src/app.ts` and by each Next app's `next.config.ts`. The web CSP is fixed per build and allows inline scripts from its own origin, which streaming pages need; a per-request nonce would make every page dynamic and was not worth the loss of the static shell.
- Dependency, container and secret scanning in CI (`.github/workflows/ci.yml`): `pnpm audit` on production dependencies, gitleaks over the whole history, and Trivy on the three container images; a high or critical finding with a fix available fails the run. An external penetration test against staging is still to be commissioned (T6.8c).
- Backups: RDS automated backups for 14 days, point-in-time recovery, with a restore tested once before launch.

## 7.5 Observability

- Structured logs with request id and PII redaction. Business figures are log lines too (`metric: order_placed`, `order_cancelled`, `payment_captured`, `payment_failed`, `queue_backlog`), turned into CloudWatch metrics by metric filters, so the API never depends on a metrics backend.
- Traces across web, API, DB and partner calls.
- Alerts: error rate above 1%, API p95 above 300 ms, orders per minute 50% below the same hour last week, payment failure rate above 10%, queue backlog, low disk or CPU. Terraform creates them per stack (`infra/stack/observability.tf`, `infra/modules/service`): the orders alarm uses a CloudWatch anomaly band that learns the weekly pattern, which is how "the same hour last week" is expressed there. All of them notify the stack's SNS topic (`alarm_email`).
- Uptime checks on home, product, checkout and `/health` from both regions: Route53 health checks from three checker regions (Singapore, Tokyo, Ireland), alarmed in us-east-1 where their metrics live.
- Traces: the API's OpenTelemetry spans go to the ADOT collector sidecar on each task and on to X-Ray; the service map and traces are in the X-Ray console per region.

### Performance

- Budgets run on every push (`apps/web/lighthouserc.cjs`, Lighthouse's mobile profile: a mid-range Android on slow 4G): LCP under 2.5 s and CLS under 0.1 as the median of three runs on home, a category and a product page; per page at most 350 KB of script, 500 KB of images, 1.2 MB in total and no third-party requests. Run them locally against a built web app and API with `pnpm --filter web perf`.
- The error reporter is loaded lazily in the browser and only when a DSN is set, so it never counts against the script budget.
- Load tests: `scripts/load/k6-launch.js` models browse and checkout sessions; the `Load test` workflow runs it against a stack by hand (`launch` profile is 2 times launch traffic for ten minutes with the NFR latency thresholds), and CI runs the `smoke` profile against the local API so the script keeps matching the routes.

## 7.6 Launch checklist

- [ ] All tasks in `06-tasks.md` phases 1 to 6 ticked, and every gate passed
- [ ] Production payment, courier and SMS accounts live in both markets, with webhooks verified
- [ ] GST registration (India) and TRN (UAE) on invoices checked by the client's accountants
- [ ] Privacy policy, terms and return policy approved by the client's lawyers in each country
- [ ] Load test passed at 2 times expected launch traffic (the `Load test` workflow with the `launch` profile against the staging stack of each market; `scripts/load/k6-launch.js` holds the traffic model and the NFR thresholds)
- [ ] Legal documents (`packages/catalog/src/legal`) reviewed by each market's advisors and the version date bumped
- [ ] Penetration test done and high or critical findings fixed
- [ ] Backup restore tested; runbook for incidents and rollback written
- [ ] Staff accounts created with the right roles; warehouse team trained on receiving, packing and returns
- [ ] Opening stock counted and loaded for both warehouses
- [ ] Analytics and alerts checked in production
- [ ] Closed beta of at least 1 week with real orders in both markets
- [ ] Mobile app approved in the App Store and Play Store for both markets (Gate 7). Not a blocker for the web launch
