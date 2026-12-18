# 3. App flow

A shopper can browse and fill a bag without an account; sign-in by phone OTP happens only at checkout, and the order is confirmed only once payment is verified or COD is chosen.

## 3.1 Shopper journey

```mermaid
flowchart LR
  D[Discover] --> P[Product page] --> B[Bag] --> S{Signed in?}
  S -- no --> O[OTP sign-in] --> AD[Address and delivery date]
  S -- yes --> AD
  AD --> PH{Pay how?}
  PH -- COD --> OK[Order placed]
  PH -- online --> PO[Pay online] --> V{Verified by gateway webhook?}
  V -- yes --> OK
  V -- no --> F[Payment failed<br/>order held 30 min] -- retry --> PO
```

- **Entry.** Home, a shared WhatsApp or Instagram link to a product, a category, or search. The market is set by the domain (for example `kapda.in` and `kapda.ae`) and can be switched in the header.
- **Discover.** Home shows categories, banners, deals and a “for you” grid. Category and search pages share one results view with filters in a bottom sheet.
- **Decide.** The product page shows gallery, price against MRP, size picker with size chart, delivery date for the saved PIN or emirate, COD and return chips, reviews and a share button for WhatsApp and Instagram.
- **Bag.** Quantities, coupon, price breakup and savings, all priced by `POST /v1/cart/price`.
- **Checkout.** Sign in with OTP if needed, pick or add an address, see the delivery date, then pay. A failed or abandoned online payment keeps the order in `pending_payment` for 30 minutes and offers a retry or COD.
- **After the order.** Order success screen, then order tracking, cancel before dispatch, return or exchange after delivery, refund to the original method (or bank or wallet for COD).

## 3.2 Warehouse journey

1. New paid and COD orders appear in the warehouse queue for the market, oldest promised date first.
2. Staff print a pick list, pick and pack, and scan each SKU to check the parcel.
3. The system books the courier and prints the shipping label and invoice; the order moves to Packed.
4. The courier collects the parcel; the first tracking scan moves the order to Shipped.
5. Returned parcels are checked on arrival: good stock goes back on the shelf, damaged stock is written off with a reason.

## 3.3 Admin and support journey

1. Add and edit products, variants, prices per market and images; switch a product on or off per market.
2. Adjust stock with a reason and watch low-stock alerts.
3. Edit home page banners, collections, coupons and delivery fees per market.
4. Look up any order by number or phone, and cancel, refund or raise a return on the shopper’s behalf. Every staff action goes to the audit log.

## 3.4 Order lifecycle

Each order has one status, because the store ships the whole order as one parcel from its market’s warehouse. Returns are kept as their own records, one per returned item, so a shopper can return one item from an order.

```mermaid
stateDiagram-v2
  [*] --> pending_payment
  [*] --> placed: COD
  pending_payment --> placed: payment verified
  pending_payment --> cancelled: 30 min timeout
  placed --> packed
  placed --> cancelled: cancel
  packed --> cancelled: cancel
  packed --> shipped
  shipped --> delivered
  shipped --> rto: delivery fails (back to warehouse)
  delivered --> return_requested: within 7 days
  delivered --> closed: return window ends
  return_requested --> closed: return refunded or rejected
  cancelled --> [*]
  rto --> [*]
  closed --> [*]
```
Refunds: prepaid cancellations and RTO are refunded automatically. Returns are separate records (`returns`, `return_items`) with their own status: requested, approved, picked_up, received, refunded, rejected.

Every status change is written to `order_events` with who made it and why.

## 3.5 Mobile app

The mobile app (phase 7) follows the same shopper journey and the same order lifecycle, through the same API. What differs:

- **Sign-in.** The OTP is read from the SMS on Android and offered by the keyboard on iOS. The refresh token lives in the device's secure storage and is sent in the request body; there is no cookie.
- **Pay.** The online step opens the gateway's native sheet (Razorpay in India; the UAE gateway with Apple Pay and Google Pay in the UAE). The order still moves to `placed` only on the verified webhook.
- **Updates.** Each status change also arrives as a push notification; tapping it opens the order.
- **Links.** A product or order link shared from WhatsApp or Instagram opens in the app when it is installed, otherwise in the browser.
