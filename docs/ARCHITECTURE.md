# Architecture

> **Status: Approved 2026-12-01 (prompt 02).** Companion documents: [DATABASE_ARCHITECTURE.md](DATABASE_ARCHITECTURE.md) (schemas, indexes), [API_CONTRACT.md](API_CONTRACT.md) (endpoints), [BUSINESS_RULES.md](BUSINESS_RULES.md) (policy). Implemented so far: Phase 0 foundation and Phase 1 authentication (§4).

## 1. High level

```
Browser ──► Vercel (React SPA, /api/* rewrite) ──► Render (Express API /api/v1) ──► MongoDB Atlas
                                                         │
                                                         ├─► Cloudinary (product images)
                                                         ├─► Payment gateway (GCash/Maya)  ◄── signed webhooks
                                                         └─► Email provider (console driver in dev)
```

One Express process (modular monolith), one database. The SPA contains both the storefront and the admin dashboard; admin routes are guarded in the UI for usability and enforced by the API.

## 2. Backend layering

Every module follows the same request path:

```
*.routes.js      route table: path, middleware (authenticate, requireRole, validate, rateLimit)
*.controller.js  HTTP only: read req.validated + req.user, call one service function, shape the response
*.service.js     business rules, transactions, calls to other modules' services
*.model.js       Mongoose schema: types, validation, indexes. No business logic.
*.schemas.js     zod request schemas (the only source of writable fields)
```

Rules:
- Controllers never touch models; services never touch `req`/`res`.
- A module reads or writes **another module's collection only through that module's service**. Example: `checkout` calls `inventory.decrementForOrder()`, never `ProductVariant.updateOne()`.
- Services receive an `actor` (`{ id, role }` or `{ system: 'payment-webhook' }`) for authorization and auditing, and an optional Mongoose `session` when they take part in a caller's transaction.
- External systems are reached only through adapters in `server/src/integrations/` (payments, storage, email).

## 3. Modules and dependency direction

Arrows point from a module to the modules it may call. There are no cycles.

```
                 ┌──────────── checkout ────────────┐
                 ▼            ▼           ▼          ▼
              carts       pricing      payments ──► orders ──► notifications
                 │            │           │          │  │
                 ▼            ▼           ▼          ▼  └────► inventory ──► catalog
              catalog     vouchers   integrations/  audit-logs
                          settings     payments
```

| Module | Owns (collections) | Responsibility | Depends on |
|---|---|---|---|
| `auth` | sessions, passwordResetTokens | Register, login, logout, refresh rotation, password reset | users, email, audit-logs |
| `users` | users | Profile, admin customer list, admin creation | audit-logs |
| `addresses` | addresses | Customer address book (max 10) | — |
| `catalog` | categories, products, productVariants | Categories, products, option matrix, SKUs, images, public listing/search | inventory (initial stock), storage adapter, audit-logs |
| `inventory` | inventoryMovements (+ stock fields on variants) | All stock changes: order decrement, restock, admin adjustment; movement ledger | — (writes variant stock through its own functions) |
| `carts` | carts | Persistent per-user cart; returns live prices and availability | catalog |
| `wishlists` | wishlists | Product-level wishlist | catalog |
| `store-settings` | storeSettings | Singleton settings (shipping fee, COD cap, hold minutes…) | audit-logs |
| `vouchers` | vouchers, voucherUsages | Voucher CRUD, eligibility check, redeem/release counters | audit-logs |
| `pricing` | — (pure functions) | Quote: line totals, voucher discount, shipping fee, total | vouchers (lookup), store-settings |
| `orders` | orders | Order state machine, timeline, customer/admin reads, fulfillment, shipping-fee adjustment, cancellation | inventory, vouchers, notifications, audit-logs |
| `payments` | payments, paymentEvents | Payment attempts, gateway webhook ingestion, payment state machine, refunds recorded | orders, integrations/payments, audit-logs |
| `checkout` | — (orchestrator) | Preview and place order; start payment for online orders | carts, addresses, pricing, inventory, orders, payments, vouchers, store-settings |
| `reviews` | reviews | Eligibility, submission, moderation, product rating aggregates | orders (eligibility), catalog (rating fields) |
| `notifications` | notifications | In-app notifications; triggers emails through the email adapter | integrations/email |
| `audit-logs` | auditLogs | Append-only admin action log | — |
| `dashboard` | — (read-only) | Admin summary aggregations | orders, catalog, inventory |
| `jobs` | — | In-process scheduled jobs (unpaid-order expiry) | orders, payments |

Why `checkout` is separate: placing an order needs carts, pricing, inventory, orders and payments together. Putting that in `orders` would make `orders` depend on `payments` while `payments` (webhooks) depends on `orders` — a cycle.

Side effects after commit: emails and other external calls happen **after** a transaction commits, never inside it. In-app notification documents are written inside the transaction so they are consistent with the order.

## 4. Authentication and authorization (Phase 1)

| Item | Design |
|---|---|
| Passwords | argon2id hash; min 8 chars, max 128; never logged or returned |
| Access token | JWT (HS256), 15 min, claims `{ sub, role }`, cookie `access_token`: `HttpOnly; Secure; SameSite=Lax; Path=/` |
| Refresh token | 256-bit random opaque value, cookie `refresh_token`: `HttpOnly; Secure; SameSite=Lax; Path=/api/v1/auth`. Stored **hashed** (SHA-256) in `sessions`, 30-day absolute expiry |
| Rotation | Every refresh issues a new refresh token and marks the old one replaced. Presenting a replaced token revokes the whole session family (theft detection) |
| Logout | Revokes the session and clears both cookies |
| Password reset | Single-use token (hashed), 30-minute expiry; same response whether or not the email exists; success revokes all sessions of the user |
| CSRF | Same-origin API (ADR-007) + `SameSite=Lax` cookies + `Origin` check on every non-GET request (must equal an allowed origin). GET handlers never change state |
| Rate limits | Login: 5 / 15 min per IP+email. Register, forgot-password: 5 / hour per IP. Refresh: 30 / 15 min per IP. Per customer: checkout preview 60 / 15 min (also caps voucher-code guessing), order placement 20 / 15 min, reviews 20 / hour. Webhooks: 300 / min per IP. Whole API: 1000 / 5 min per IP, health checks exempt. In-memory store (single Render instance); move to a shared store if the API is ever scaled out |
| `authenticate` middleware | Verifies the access token, then loads the user (one indexed read) and rejects `isActive: false`. Deactivation takes effect immediately |
| `requireRole('admin')` | On every `/admin/*` router |
| Ownership | Customer queries always include `userId: actor.id` (e.g. `Order.findOne({ orderNumber, userId })`). Another customer's resource returns **404**, not 403, so IDs can't be probed |
| Mass assignment | Services build updates only from `req.validated` fields listed in the zod schema; Mongoose `strict` mode on |

## 5. Checkout and order placement

### 5.1 Preview — `POST /checkout/preview`
Reads cart, address, voucher code and payment method; returns the server-calculated quote and blocking problems (out of stock, inactive product, COD over cap, voucher invalid). Writes nothing.

### 5.2 Place order — `POST /orders` with `Idempotency-Key`

```
1. Validate input. Look for an existing order with (userId, idempotencyKey):
     same request hash → return it (200);  different hash → 409 IDEMPOTENCY_KEY_REUSED.
2. Outside any transaction: load settings, cart, address (ownership), voucher; build quote with pricing.
3. Transaction (session.withTransaction, retried automatically on transient errors):
     a. For each line, sorted by variantId:
          findOneAndUpdate({ _id, isActive: true, stockOnHand: { $gte: qty } },
                           { $inc: { stockOnHand: -qty }, $set: { hasBeenOrdered: true } }, { new: true })
          no match → abort 409 OUT_OF_STOCK (details: sku, available)
          price differs from quote → abort 409 PRICE_CHANGED
        Product of each line must still be `active` → else 409 PRODUCT_UNAVAILABLE.
     b. Voucher: conditional $inc of usage counters (see DATABASE_ARCHITECTURE: vouchers) → else 409 VOUCHER_LIMIT_REACHED.
     c. Insert order (snapshots, totals, status, paymentDueAt for online).
     d. Insert one inventory movement per line (type order_placed).
     e. Remove purchased lines from the cart; insert in-app notification.
4. After commit:
     COD    → send confirmation email (best effort) → 201 { order }.
     Online → payments.createAttempt(order) → 201 { order, payment: { checkoutUrl } }.
              Gateway error → attempt marked failed; order stays pending_payment; 201 with payment.error so the
              client can offer "Try again" (POST /orders/:orderNumber/payment-attempts) until paymentDueAt.
```

Consistency guarantees:
- Stock can never go negative: the decrement is conditional on `stockOnHand >= qty`.
- Order, stock decrement, movements and voucher counters commit together or not at all.
- Prices, discounts, shipping and totals are computed only on the server; the client sends variant IDs and quantities.
- A double-click or retried request with the same `Idempotency-Key` cannot create two orders (unique index).
- External gateway calls never run inside a transaction.

## 6. State machines

Order status and payment status are **separate fields** (fixes the earlier overlap where `payment_failed`/`refunded` were listed as order states).

### 6.1 Order status (`orders.status`)

```mermaid
stateDiagram-v2
  [*] --> pending_payment: online order placed
  [*] --> placed: COD order placed
  pending_payment --> placed: payment confirmed (webhook)
  pending_payment --> cancelled: hold expired (job) / customer cancels
  placed --> processing: admin
  placed --> cancelled: customer or admin
  processing --> packed: admin
  processing --> cancelled: admin
  packed --> cancelled: admin
  packed --> shipped: admin (tracking text optional)
  shipped --> delivered: admin (COD: records collection)
  shipped --> delivery_failed: admin
  delivery_failed --> shipped: admin re-attempt
  delivery_failed --> returned: admin confirms parcel back (restock)
  delivered --> [*]
  cancelled --> [*]
  returned --> [*]
```

Every transition is a conditional update on the current status (`updateOne({ _id, status: from }, …)`), so two admins or an admin and a job cannot apply conflicting transitions. Each appends to `statusHistory` (the customer timeline) and, for admin actions, writes an audit log entry.

Stock effects: `cancelled` restocks every line once; `returned` restocks once. Restock movements carry a unique `dedupeKey` so a retry can't restock twice. Voucher usage is released on `cancelled` (not on `returned`).

### 6.2 Payment status (`orders.paymentStatus`)

```mermaid
stateDiagram-v2
  state "COD" as cod {
    [*] --> unpaid
    unpaid --> collected: admin marks delivered / collected
    unpaid --> failed_collection: delivery failed
    failed_collection --> collected: re-attempt succeeds
  }
  state "Online" as online {
    [*] --> pending
    pending --> paid: verified webhook
    pending --> failed: gateway reports failure (retry allowed until due)
    failed --> pending: new attempt
    pending --> expired: hold elapsed
    failed --> expired: hold elapsed
    paid --> refund_pending: order cancelled after payment
    refund_pending --> refunded: admin records manual refund
  }
```

Payment attempts (`payments` collection) have their own status mapped from the gateway by the adapter; `orders.paymentStatus` is the order-level summary.

### 6.3 Who may do what

| Action | Allowed when | Actor |
|---|---|---|
| Cancel order | `pending_payment` or `placed` | Customer (own order) |
| Cancel order | `pending_payment`…`packed` | Admin (reason required) |
| Mark processing / packed / shipped | Forward one step only | Admin |
| Mark delivered | `shipped` | Admin; COD requires confirming the amount collected |
| Mark delivery failed / returned | As in 6.1 | Admin |
| Change shipping fee on an order | COD, `paymentStatus: unpaid`, status `placed`/`processing`/`packed` | Admin (reason required) |
| Record refund | `paymentStatus: refund_pending` | Admin (amount, gateway reference, reason) |

## 7. Online payments (Phase 5, implemented)

Gateway: PayMongo Checkout Sessions (ADR-018). `PaymentProvider` interface, implemented once per gateway in `integrations/payments/` (`paymongo.js`, and `sandbox.js` for development and tests):

```js
createCheckout({ order, payment, channel, successUrl, cancelUrl }) // → { providerPaymentId, checkoutUrl }
verifyWebhook({ rawBody, headers })                                 // → boolean (constant-time signature check)
parseWebhook({ rawBody })                                           // → { eventId, type, outcome: paid|failed|ignored, providerPaymentId, amountCentavos, currency, providerReference }
getPaymentStatus({ providerPaymentId })                             // → { status: paid|pending|expired, amountCentavos?, currency? } (reconciliation)
expireCheckout({ providerPaymentId })                               // closes an open checkout (best effort)
```

Selected by `PAYMENT_PROVIDER` (`none` | `sandbox` | `paymongo`). `payments.service` owns attempts, webhooks and expiry; checkout and order cancellation call it. Order status and gateway status never mix: the gateway's view lives on the `payments` attempt, the order only moves through its own state machine.

Webhook handling, `POST /api/v1/payments/webhooks/:provider`:
1. Route uses `express.raw()` (mounted before `express.json()`); unknown provider → 404.
2. Invalid signature → 401, nothing stored.
3. Insert `paymentEvents` row (unique `provider + eventId`). Already `processed` → 200 immediately (duplicate delivery).
4. Find the attempt by `providerPaymentId`; check amount and currency equal the attempt → else mark event `failed`, alert admin, 200 (don't make the gateway retry a bad event forever).
5. Transaction: forward-only conditional update of the attempt and the order (`pending_payment → placed`, `paymentStatus → paid`); mark event processed.
6. **Late payment** (order already `cancelled`/`expired`): record payment as paid, set `paymentStatus: refund_pending`, notify admin. Stock is not re-taken automatically.
7. Unexpected error → 500 so the gateway retries; the event row keeps `attempts` and the last error.

The browser's return URL only shows "We're confirming your payment"; the page polls the order until the webhook lands.

Expiry job (`server.js`, every 60 s, never overlapping in one process): finds `status: pending_payment, paymentDueAt < now` (indexed). It asks the gateway first; a paid status is applied as in step 5, and a lookup error skips that order until the next run (never cancel an order that may be paid). Otherwise it cancels in a transaction with a conditional update (`paymentStatus: expired`, system timeline entry), restocks through the inventory service (deduplicated movements), marks open attempts expired, then closes the checkout at the gateway. Safe to run on more than one instance because every step is conditional; a payment arriving after the cancel becomes `refund_pending` (step 6).

Failure cases: gateway down at placement → the order keeps its stock as `pending_payment` with `paymentStatus: failed` and the customer retries until `paymentDueAt`; webhook lost → the expiry job's status lookup applies the payment; webhook and expiry at the same time → exactly one of the two conditional updates wins, the other sees the new state (paid in time, or cancelled + `refund_pending`); duplicate webhook → deduplicated by event id. Late payments and amount mismatches also send an in-app admin alert (Phase 6).

## 7a. Admin operations (Phase 6, implemented)
- Module services: `adminOrders` (queue, fulfilment, cancel, shipping fee, refunds, notes), `vouchers`, `reviews`, `notifications`, `adminCustomers`, `dashboard`. Routes are mounted under `/api/v1/admin` behind `authenticate` + `requireRole('admin')`.
- Every order change is one conditional update on the expected `status` (and `paymentStatus` where it matters). If another admin, the customer or the expiry job changed the order first, the update matches nothing and the API answers `409` — two admins clicking at once produce exactly one transition and one timeline entry.
- Cancel and return run in a transaction with their restock (`inventoryService.returnForOrder`, `dedupeKey` per order and variant, so stock comes back once) and, for cancel, the voucher release. Paid orders become `refund_pending`; the refund itself is made in the gateway dashboard and then recorded (amount, gateway reference, reason).
- COD lifecycle: `unpaid` → `collected` only when the admin marks the order delivered and enters exactly the order total; a failed delivery sets `failed_collection`. The shipping fee of a COD order can change until it ships (never after payment); the change is stored in `shippingFeeAdjustments`.
- Every admin write produces an audit entry; customer-visible changes add a timeline entry and a notification.
- Failure cases: notification write fails → logged, the order change stands; transaction conflict → retried by the driver, then `409`; voucher limit hit by a concurrent checkout → `409 VOUCHER_LIMIT_REACHED` and nothing is written; review moderated while another admin changes it → `409`.

## 8. Catalogue and search
- Public listing returns only `status: active` products, paginated (default 24, max 60).
- Filters: category, price range, text query. Sorts: newest, price ascending/descending, name.
- Search uses a MongoDB text index on name (weight 10), brand (5) and tags (3). Limitations: whole-word matching, no typo tolerance or prefix search. Atlas Search can replace it later without API changes.
- Availability on cards is computed per page from the variants of the products shown (one query), so no denormalized stock flag has to be kept in sync.

## 9. Error handling, logging, audit
- Error envelope and codes: see [API_CONTRACT.md](API_CONTRACT.md).
- Request logs: method, path without query, status, request ID. No bodies, cookies or tokens (Phase 0 logger).
- Audit log: every admin write, with before/after of the changed fields only, actor, request ID and a keyed hash of the IP.

## 10. Frontend structure
- `services/` — one file per API area, all through `apiClient.js`.
- Server state is fetched per page; a data-fetching library (TanStack Query) is proposed in Phase 2 when lists, caching and invalidation start to matter. Global client state only for the current user and cart count.
- Route guards: `RequireAuth` (customer pages) and `RequireAdmin` (admin layout). They redirect for usability; the API is authoritative.

## 11. Future multi-vendor seam (documentation only)
Not built in v1. Where a vendor concept would attach later:
- `catalog`: products would gain an owning merchant; listing filters by it.
- `checkout`/`orders`: one cart could produce several merchant orders; today one checkout produces one order.
- `payments`: settlement and payouts per merchant.
- `store-settings`: per-merchant settings beside store-wide ones.

Because every module talks to others only through services, these changes stay inside those modules and a versioned data migration. No `vendorId`/`sellerId` fields are added now.
