# 4. UI/UX design

The shopper app follows the approved [Figma](https://www.figma.com/design/RaNCh4ltq5y1pdmIYrVLqQ) direction A, Bazaar Pop: a warm cream page, coral for actions and prices, deep indigo for text, and Plus Jakarta Sans. The goal is app open to placed order in under 60 seconds on a budget Android phone.

## 4.1 Design tokens

They live in `packages/ui` (`src/tokens.css` as a Tailwind `@theme`, `src/tokens.ts` as values for the mobile app); the web app and the admin console import them.

| Token | Value | Use |
| --- | --- | --- |
| `coral` | #D9381E | Primary buttons, selected states, sale badges |
| `coral-soft` | #FFEAE3 | Chip and badge backgrounds |
| `ink` | #1F1B4D | Text, icons, secondary buttons |
| `muted` | #6B6880 | Secondary text, struck-through MRP |
| `line` | #EFE3DA | Borders and dividers |
| `cream` | #FFF8F3 | Page background |
| `success` | #0E8A4F | Discount percent, delivery and stock good news |
| `sun` | #FFC83D | Ratings and highlights |
| `radius-card` | 14 px | Cards, sheets, images |
| Font | Plus Jakarta Sans | All text; sizes 12, 14, 16, 20, 28 |

## 4.2 Screens

| Screen | Route (web) | Key parts | Status |
| --- | --- | --- | --- |
| Legal pages | `/legal/privacy`, `/legal/terms`, `/legal/returns` | The market's versioned privacy policy, terms of sale and returns policy from `packages/catalog`; linked from the account page, the cookie banner and the checkout button. The cookie banner asks once per device (analytics only; essential cookies need no consent) and the account page holds the marketing switch, "Download my data" and "Delete my account" | Phase 6 (T6.9b) |
| Home | `/` | Header with delivery PIN, search, category rings, hero banner, trust chips, deals grid | Phase 0 |
| Category | `/c/[category]` | Results grid, filter and sort bottom sheets | Phase 0 (filters in phase 2) |
| Search | `/search` | Autocomplete, recent searches, results | Phase 0 (autocomplete in phase 2) |
| Product | `/p/[slug]` | Gallery, price block, size picker, delivery date, sticky add-to-bag, share | Phase 0 (plain share button) |
| Wishlist | `/wishlist` | Saved items grid | Phase 0 |
| Bag | `/bag` | Lines, coupon, price breakup, savings, sticky checkout bar | Phase 0 |
| Sign in | `/login` | Phone field, OTP boxes with auto-fill, resend timer | To build |
| Checkout | `/checkout` | Address, delivery date, payment options, COD note, place order | Placeholder |
| Order success | `/orders/[id]/success` | Confirmation, delivery date, share | To build |
| Orders and tracking | `/orders`, `/orders/[id]` | Status timeline, cancel, return | Built (T4.6) |
| Return | `/orders/[id]/return` | Items to return or exchange, reason, photos; the pickup is booked by support on approval and the refund method follows the payment (bank details are asked for on the order page when needed) | Built (T4.6) |
| Account | `/account` | Profile, addresses, market, help | Placeholder |
| Admin console (`apps/admin`, port 3100 locally) | `admin.` subdomain | Products and prices, inventory (stock, suppliers, purchase orders, receiving, counts, adjustments), orders and refunds, warehouse queue, home page content, coupons, reports, staff, audit log | Shell, data table, warehouse queue, returns, refunds, reports, products and the stock levels screen built (T5.1, T5.2b, T5.3b); the rest follows in phase 5 |
| Mobile app | Expo, iOS and Android | The shopper screens above with native bottom tabs, native payment sheets and push notifications; the same tokens from `packages/ui` | Phase 7 |

## 4.3 Patterns

- **Navigation.** Bottom nav on phones (Home, Categories, Wishlist, Account) with the bag in the header; a top bar with search on desktop.
- **Sheets, not pages.** Filters, sort, size chart and coupon entry open as bottom sheets so the shopper keeps their place.
- **Sticky actions.** Add to bag on the product page and checkout on the bag page stay in thumb reach.
- **Price clarity.** Selling price, struck MRP and discount percent on every card; savings in currency on the bag; COD and delivery fee shown before checkout.
- **Trust chips.** Free delivery, COD and 7-day returns on home and product pages; photo reviews from verified buyers.
- **Loading.** Skeleton cards, images served as AVIF or WebP at the card’s size; the bag works offline.
- **States.** Every list has an empty state with a next step; errors say what happened and offer a retry.
- **Language.** English only in both markets; all copy lives in one message file.
- **Accessibility.** WCAG 2.2 AA contrast, 44 px touch targets, labels on icon buttons, focus rings, reduced motion respected.
- **Motion.** Short feedback on add to bag, wishlist heart and order success; nothing that delays a task.

## 4.4 Reference screens

The approved home, product and bag screens at phone width. Phase 0 builds the web app to match them, and the mobile app follows the same layouts:

![Home](images/web-home.png)

![Product](images/web-product.png)

![Bag](images/web-bag.png)
