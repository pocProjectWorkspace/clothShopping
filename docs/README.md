# Project docs

Specification for the kapda clothing store: a single brand selling its own products in India and the UAE. Read in order; `06-tasks.md` is the build backlog.

1. [Requirements](01-requirements.md)
2. [Implementation plan](02-implementation-plan.md)
3. [App flow](03-app-flow.md)
4. [UI/UX design](04-ui-ux.md)
5. [Schema and API](05-schema-and-api.md)
6. [Build backlog](06-tasks.md)
7. [Production readiness](07-production-readiness.md)

Source documents: the [product plan](https://claude.ai/artifact/Akb2PzLAZ2nuGoD1vtwC8z), the [technical documentation](https://claude.ai/artifact/5HxfTvxQbMEAU2mZD44TqA) and the [Figma file](https://www.figma.com/design/RaNCh4ltq5y1pdmIYrVLqQ) (direction A, Bazaar Pop). These markdown files are the copy the code follows.

## Decisions on record (18 Dec 2026)

- Single store with its own stock, not a marketplace.
- India and the UAE are two markets on one codebase, each with its own deployment, database and warehouse.
- UAE orders ship from the UAE warehouse.
- The inventory system is built in-house; there is no outside inventory or ERP system.
- Each order has one status; returns are separate records.

## Decisions added 19 Dec 2026

- No code existed before this repository. Phase 0 scaffolds the monorepo from these docs; the screenshots in `images/` are the reference design.
- A shopper mobile app for iOS and Android (Expo) is in scope as phase 7. It starts once Gate 2 passes, runs beside phases 3 to 6, and is released after the web launch. The web launch never waits for it.

## Still open

- UAE payment gateway and courier partner.
- Whether the UAE entity is mainland or free zone.
- Brand name, logo and final colours (kapda is a placeholder).
