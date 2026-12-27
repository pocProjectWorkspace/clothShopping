# apps/mobile: shopper mobile app

Expo (SDK 58) with Expo Router, for iOS and Android. It is the shopper web app's journeys on the same API; read `CLAUDE.md` at the root first. Before touching an Expo or React Native API, check the current docs: `npx @expo/agent-cli docs:search <query>`, or https://docs.expo.dev/llms.txt. Expo changes every SDK; do not write from memory.

- **Routes** live in `src/app/`; every file there is a screen and `_layout.tsx` files are navigators. `(tabs)` holds Home, Categories, Wishlist and Account; the bag is a stack screen above the tabs, opened from the header's `BagButton`. Components, hooks and libraries stay outside `src/app/`.
- **Market** comes from `EXPO_PUBLIC_MARKET` through `src/lib/market.ts`, like `NEXT_PUBLIC_MARKET` on the web. Every API call goes through `apiFetch` in `src/lib/api.ts`, which sends `X-Market` and, once signed in, the bearer token. The API host is `EXPO_PUBLIC_API_URL`. Never branch on the market code in screens.
- **Tokens** come from `@kapda/ui/tokens` through `src/theme.ts` (`colors`, `radii`, `fontSizes`, `tapTarget`). Do not import `@kapda/ui` itself here: its components are for the DOM. Tap targets are at least `tapTarget` (44) on each side.
- **Strings** come from `t()` in `@kapda/catalog`; the root lint forbids literal copy in JSX and in `accessibilityLabel`-style props. English only.
- **Secrets on the device**: tokens go in `expo-secure-store`, never `AsyncStorage` (T7.2). Prices, tax and stock are never computed here; the API answers and the app renders.
- **Native code** is generated (Continuous Native Generation): there is no `ios/` or `android/` directory to edit. Configure native behaviour in `app.json` and config plugins. Install packages with `npx expo install <package>` from this directory so versions match the SDK, then run `pnpm install` at the repository root: a filtered add leaves other workspace packages with broken links.
- **Testing**: Vitest for pure logic in `src/**/*.test.ts` (`vitest.config.ts` aliases the shared packages to their sources). Device flows use Maestro from T7.2. `pnpm --filter mobile typecheck` and the root `pnpm lint` must stay green.
- **Running**: `pnpm dev:mobile` builds the shared packages and starts the Expo dev server; press `a` for an Android emulator or `i` for an iOS simulator, or scan the QR code with a development build.
