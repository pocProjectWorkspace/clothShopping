# apps/web: shopper web app

Next.js 16 App Router with Cache Components. Before writing code here, read the matching guide in `node_modules/next/dist/docs/` (start at `llms.txt`). Conventions this app follows:

- **Cache Components are on** (`cacheComponents: true`, `partialPrefetching: true` in `next.config.ts`). Pages are prerendered into a static shell. Anything that reads `params`, `searchParams`, `cookies()` or `headers()` must sit inside a `<Suspense>` boundary, as deep in the tree as possible. Pass the promise down and `await` it in the leaf component.
- **Dynamic routes list their params.** `/p/[slug]` and `/c/[category]` export `generateStaticParams` with every demo slug. Unknown slugs call `notFound()`.
- **Client state** (bag, wishlist, recent searches, delivery location) lives in Zustand stores under `src/store`, persisted to `localStorage`. Gate anything that differs between server and client behind `useHydrated()` from `src/lib/hydration.ts` to avoid hydration mismatches.
- **Prices are never computed in components.** Use `priceBag`, `fromPrice` and `formatMoney` from `@kapda/catalog`. Phase 0 reads demo data directly; T2.9 swaps `src/lib/catalogue.ts` for API calls without touching the screens.
- **Strings** come from `t()` in `@kapda/catalog` (the `en` message file). No user-facing text in JSX literals.
- **Market** comes from `NEXT_PUBLIC_MARKET` through `src/lib/market.ts`. Read values from the market record; never `if (market === 'AE')`.
- **Styling** is Tailwind CSS 4 through `@tailwindcss/turbopack`, with the Bazaar Pop tokens declared in `src/app/globals.css` under `@theme`. Use token classes (`bg-coral`, `text-ink`, `rounded-card`), not raw colours. Tap targets are at least 44 px (`.tap`).
- **Images**: product media are SVGs under `public/demo`, so `next/image` serves them unoptimised automatically. Always pass `alt`.
- **Testing**: Vitest for pure logic in `src/**/*.test.ts`; Playwright in `e2e/` against `next start`. Cache Components keeps recently visited routes mounted but hidden, so prefer `getByRole` locators, which skip hidden content.
- **Routing**: `proxy.ts` replaced `middleware.ts` in Next 16. `next lint` is gone; the root ESLint config lints this app.
