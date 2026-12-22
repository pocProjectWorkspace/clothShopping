# apps/admin: staff console

Next.js 16 App Router on port 3100, for store staff only. Read `apps/web/AGENTS.md` first: the same Next 16 notes apply (`proxy.ts` not `middleware.ts`, no `next lint`, read `node_modules/next/dist/docs/` before writing routes). Differences from the shopper app:

- **No Cache Components.** Every screen is behind sign-in, so pages are client components that fetch after the session check. There is nothing to prerender beyond the shell.
- **Sign-in is two steps.** Phone OTP gives a session with `amr: ['otp']`; every `/v1/admin/*` route then answers 403 with `reason: 'totp_enrolment_required'` or `'totp_required'` until the staff member has set up and verified an authenticator app (`POST /v1/auth/totp/enrol|confirm|verify`). `src/lib/auth.ts` turns those answers into a `staffState` the `Shell` acts on; never special-case them in screens.
- **Roles decide the navigation, the API decides access.** `src/lib/nav.ts` lists the sections and the roles that see them; it hides links, it does not protect anything. Every admin route on the API checks the role itself.
- **Tokens and shared components** come from `@kapda/ui` (`tokens.css` through Tailwind, `OtpBoxes`). Strings come from `t()` in `@kapda/catalog` under `admin.*` and `login.*`.
- **Market** comes from `NEXT_PUBLIC_MARKET` (`src/lib/market.ts`); the console serves one market's deployment like the shopper app. `NEXT_PUBLIC_WEB_URL` (default `http://localhost:3000`) is the shopper site, used for "View in store" links.
- **Browser tests** (`pnpm --filter admin test:e2e`) start the built API, this app on 3100 and the shopper web app on 3000, so a flow can end on the storefront. Each test grants itself a staff role through `POST /v1/dev/staff` (fake SMS mode) and signs in with the shared helper in `e2e/staff.ts`.
- **Testing**: Vitest for pure logic in `src/**/*.test.ts`. Playwright for the console arrives with T5.1b.
