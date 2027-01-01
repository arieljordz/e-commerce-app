# API contract

> **Status: Approved 2026-12-01 (prompt 02).** Implemented so far: `GET /health` (Phase 0); auth and `/me` profile/password endpoints (Phase 1); public and admin catalogue endpoints (Phase 2). Each endpoint gets concrete zod schemas and tests in the phase that builds it; this document is updated in the same change.

Base path: `/api/v1`. JSON everywhere except payment webhooks (raw body).

## Conventions

**Envelope**
- Success: `{ "data": ..., "meta": ... }` (`meta` only for lists).
- Error: `{ "error": { "code", "message", "details"?, "requestId" } }`. `requestId` equals the `X-Request-Id` response header. Unexpected errors return `500 INTERNAL_ERROR` with a generic message.

**Auth** — cookies set by the API (ARCHITECTURE §4). Roles: 🌐 public, 👤 customer (signed in), 🛠 admin. Customer resources are scoped to the signed-in user; someone else's resource returns `404`.

**Pagination** — `?page=1&limit=24`. `limit` max 60 (storefront) / 100 (admin). `meta: { page, limit, total, totalPages }`.

**Money** — every amount is an integer `…Centavos` field plus `currency: "PHP"`. The client never sends prices, totals or stock.

**Writes** — unknown body fields are stripped. Admin updates that can conflict (`store-settings`, products) send the `version` they read; a stale version returns `409 VERSION_CONFLICT`.

**Data version** — every answer has an `X-Data-Version` header: the time of the last restore in ms, or 0. When it moves forward, the client reloads, because everything it has loaded is out of date.

**Common status codes / error codes**

| HTTP | `code` | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Body/query/params fail the schema (`details: [{ path, message }]`) |
| 400 | `INVALID_JSON` | Malformed JSON |
| 400 | `RESET_TOKEN_INVALID`, `INVALID_PASSWORD` | Reset link invalid/expired/used; wrong current password |
| 401 | `UNAUTHORIZED` | Not signed in / token expired (client calls refresh once, then retries) |
| 401 | `INVALID_CREDENTIALS` | Login failed (same answer for unknown email, wrong password, deactivated account) |
| 401 | `SESSION_ROTATED` | Refresh token was rotated by a concurrent request within 30 s; the client retries with its updated cookie |
| 403 | `FORBIDDEN` | Signed in but wrong role, or `Origin` check failed |
| 404 | `NOT_FOUND` | Missing or not yours |
| 409 | `OUT_OF_STOCK`, `PRICE_CHANGED`, `PRODUCT_UNAVAILABLE`, `VOUCHER_INVALID`, `VOUCHER_LIMIT_REACHED`, `COD_LIMIT_EXCEEDED`, `INVALID_STATE_TRANSITION`, `IDEMPOTENCY_KEY_REUSED`, `VERSION_CONFLICT`, `EMAIL_TAKEN`, `SKU_TAKEN`, `SKU_LOCKED` | Business rule conflicts |
| 409 | `SLUG_TAKEN`, `SLUG_LOCKED`, `CATEGORY_IN_USE`, `CATEGORY_HAS_CHILDREN`, `CATEGORY_TOO_DEEP`, `PRODUCT_INCOMPLETE` (`details`: what is missing), `OPTIONS_LOCKED`, `VARIANT_EXISTS`, `LAST_ACTIVE_VARIANT`, `IMAGE_LIMIT_REACHED`, `IMAGE_REQUIRED`, `DUPLICATE` (unique-index race) | Catalogue conflicts (Phase 2) |
| 409 | `INSUFFICIENT_STOCK` (`details: { stockOnHand }`), `CART_FULL` (50 lines), `WISHLIST_FULL` (100 products) | Cart and inventory conflicts (Phase 3) |
| 409 | `CART_EMPTY`, `ADDRESS_NOT_FOUND`, `ADDRESS_LIMIT`, `PAYMENT_METHOD_UNAVAILABLE`, `COD_LIMIT_EXCEEDED`, `PRICE_CHANGED` (`details: { totalCentavos }`), `IDEMPOTENCY_KEY_REUSED`, `OUT_OF_STOCK` / `PRODUCT_UNAVAILABLE` (`details: { problems }` or `{ variantId }`) | Checkout and orders (Phase 4) |
| 409 | `PAYMENT_ATTEMPT_IN_PROGRESS` | Another request is still opening a gateway checkout for this order; wait and call `payment-attempts` again, which then returns that checkout |
| 400 | `INVALID_UPLOAD` | Multipart request without exactly one file in the `image` field |
| 413 | `PAYLOAD_TOO_LARGE` | Body over 100 KB (image uploads have their own limit) |
| 413 | `FILE_TOO_LARGE` | Image over 5 MB |
| 415 | `UNSUPPORTED_IMAGE_TYPE` | File bytes are not JPEG, PNG or WebP (declared type and file name are ignored) |
| 423 | `RESTORE_IN_PROGRESS` | A backup is being restored: every change is refused, reading goes on. Try again in a minute |
| 429 | `RATE_LIMITED` | Rate limit hit; `Retry-After` header set. Limits: ARCHITECTURE §4 (auth), plus per customer: checkout preview 60 / 15 min, order placement 20 / 15 min, reviews 20 / hour; webhooks 300 / min per IP; every API request 1000 / 5 min per IP (health checks exempt) |

---

## Operations
| Method & path | Role | Notes |
|---|---|---|
| `GET /health` | 🌐 | `200 { data: { status: "ok", database, uptimeSeconds } }`. **Implemented.** Liveness for Render; never rate-limited |
| `GET /health/ready` | 🌐 | **Implemented (Phase 7).** `200 { data: { status: "ready", database: "connected" } }`, otherwise `503` with `status: "unavailable"`. For uptime monitors |
| `GET /store/version` | 🌐 | `{ ok: true }`; what counts is the `X-Data-Version` header. Never cached. Open pages ask it when they come back into view |
| `GET /store` | 🌐 | **Implemented (Phase 7).** Public store details for the storefront header, footer, page titles and policy pages: `{ storeName, contactEmail, contactPhone, currency, shippingFeeCentavos, freeShippingThresholdCentavos, codEnabled, codMaxOrderTotalCentavos, onlinePaymentEnabled }`. `onlinePaymentEnabled` is true only when the admin has turned online payment on **and** the server has a gateway configured. Cached 60 s |

## Auth — Phase 1 (implemented)
| Method & path | Role | Request | Response / notes |
|---|---|---|---|
| `POST /auth/register` | 🌐 | `{ name, email, password, privacyConsent: true }` | `201 { data: { user } }`, signs in (sets cookies). `409 EMAIL_TAKEN`. Rate-limited |
| `POST /auth/login` | 🌐 | `{ email, password }` | `200 { data: { user } }` + cookies. Wrong email or password → same `401 INVALID_CREDENTIALS`. Rate-limited |
| `POST /auth/refresh` | 🌐 (refresh cookie) | — | `204`, new cookies. Replayed old token within 30 s → `401 SESSION_ROTATED` (no revocation); after that → `401` and the session family is revoked. Rate-limited |
| `POST /auth/logout` | 🌐 (refresh cookie) | — | Always `204`; revokes the session family and clears cookies. Works after the access token has expired |
| `POST /auth/forgot-password` | 🌐 | `{ email }` | Always `202` (no account enumeration). Rate-limited |
| `POST /auth/reset-password` | 🌐 | `{ token, password }` | `204`; token single-use; all sessions revoked and earlier access tokens rejected. `400 RESET_TOKEN_INVALID`. Rate-limited. The emailed link is `<APP_URL>/reset-password#token=…` (fragment, never sent to servers) |
| `GET /auth/me` | 👤 | — | `{ data: { user } }` — used by the SPA on load |

`user` = `{ id, name, email, phone, role, createdAt }`.

## Account — Phases 1 and 4
| Method & path | Role | Request | Notes |
|---|---|---|---|
| `PATCH /me` | 👤 | `{ name?, phone? }` | **Implemented.** `phone: ""` clears it; spaces/dashes are stripped. Email change deferred |
| `POST /me/password` | 👤 | `{ currentPassword, newPassword }` | **Implemented.** `204`; signs out every other session and issues fresh cookies for this one. `400 INVALID_PASSWORD`. Rate-limited |
| `GET /me/addresses` | 👤 customer | — | **Implemented (Phase 4).** Default first |
| `POST /me/addresses` | 👤 customer | `{ recipientName, phone (PH mobile; spaces/dashes stripped), line1, line2?, barangay, city, province, region, postalCode (4 digits), label?, isDefault? }` | `201`. The first address becomes the default. Max 10 → `409 ADDRESS_LIMIT` |
| `PATCH /me/addresses/:id` | 👤 customer | any of the fields; `null` or `""` clears `label`/`line2`; `isDefault: true` | Not yours → `404` |
| `DELETE /me/addresses/:id` | 👤 customer | — | `204`. Past orders keep their snapshot. Deleting the default promotes the newest remaining address |
| `POST /me/addresses/:id/default` | 👤 customer | — | Sets the default in one transaction (a unique partial index allows only one); returns the list |
| `GET /me/notifications` | 👤 | `?page&limit (default 20, max 50)&unread=true` | **Implemented (Phase 6).** Newest first: `{ id, type: order_status\|payment\|review\|admin_alert, title, body, link, readAt, createdAt }`; `meta.unreadCount` included. Kept 180 days |
| `GET /me/notifications/unread-count` | 👤 | — | `{ unreadCount }` (the header badge polls this every 60 s) |
| `POST /me/notifications/:id/read` | 👤 | — | Returns the notification. Not yours → `404`. **Changed** from the planned `POST /me/notifications/read` with ids |
| `POST /me/notifications/read-all` | 👤 | — | `{ updated }` |

## Catalogue (public) — Phase 2 (implemented)
| Method & path | Role | Request | Notes |
|---|---|---|---|
| `GET /categories` | 🌐 | — | Active tree `[{ id, name, slug, description, parentId, isActive, sortOrder, children }]` sorted by `sortOrder` then name. A hidden parent hides its children. Cached 60 s |
| `GET /products` | 🌐 | `?q&category=<slug>&minPrice&maxPrice&sort=relevance\|newest\|price_asc\|price_desc\|name&page&limit` | Active products only; `category` includes its subcategories; `minPrice`/`maxPrice` are **whole pesos** and match overlapping price ranges; default sort `relevance` with `q`, else `newest`; `limit` default 24, max 60. Cards: `{ id, slug, name, brand, image, priceMinCentavos, priceMaxCentavos, compareAtPriceCentavos, currency, ratingAverage, ratingCount, available }` (`compareAtPriceCentavos` of the cheapest active variant) |
| `GET /products/:slug` | 🌐 | — | Card fields plus `description, tags, images[{ id, url, alt }], options, categories[{ id, name, slug }]` and active variants `{ id, sku, optionValues, priceCentavos, compareAtPriceCentavos, currency, available, lowStock }`. Exact stock counts are not exposed; `lowStock` is true when in stock and ≤ threshold. Drafts and archived products return 404 |
| `GET /products/:slug/reviews` | 🌐 | `?page&limit` | Published reviews only, newest first: `{ id, rating, title, body, authorName (first name only), createdAt }`. **Implemented (Phase 6)** |

## Cart and wishlist — Phase 3 (implemented)
Customer accounts only: admins get `403 FORBIDDEN`, guests `401`. Every cart response is the whole cart, re-priced from the catalogue (`Cache-Control: no-store`). The client never sends prices; stock is checked here but only reserved when an order is placed (Phase 4).

| Method & path | Role | Request | Notes |
|---|---|---|---|
| `GET /cart` | 👤 | — | `{ items, itemCount, subtotalCentavos, currency, warnings[] }` |
| `POST /cart/items` | 👤 | `{ variantId, quantity? (1–99, default 1) }` | Adds to an existing line. Capped at available stock and 99 (warning `QUANTITY_LIMITED`). `409 PRODUCT_UNAVAILABLE` (inactive variant, product not active), `409 OUT_OF_STOCK`, `409 CART_FULL` |
| `PATCH /cart/items/:variantId` | 👤 | `{ quantity (0–99) }` | `0` removes; capped like add; `404` if not in the cart |
| `DELETE /cart/items/:variantId` | 👤 | — | Returns the cart |
| `DELETE /cart` | 👤 | — | Clears; returns the empty cart |
| `GET /wishlist` | 👤 | — | Product cards of saved **active** products, newest first |
| `PUT /wishlist/:productId` | 👤 | — | `204`. Idempotent. `404` unless the product is active; `409 WISHLIST_FULL` |
| `DELETE /wishlist/:productId` | 👤 | — | `204`. Idempotent |

Cart line: `{ variantId, productId, productName, productSlug (null unless active), image, sku, optionValues, unitPriceCentavos, compareAtPriceCentavos, quantity, maxQuantity, lowStock, lineTotalCentavos, status: ok | out_of_stock | unavailable }`. Lines that are not `ok` stay in the cart but are left out of `itemCount` and `subtotalCentavos`; checkout will refuse them.

Warnings (`{ code, variantId, message, ... }`), each reported once: `PRICE_CHANGED` (`previousPriceCentavos`, `priceCentavos`; compared with the price the customer last saw), `QUANTITY_REDUCED` (stock fell below the line quantity; the line is lowered), `OUT_OF_STOCK`, `UNAVAILABLE`, `QUANTITY_LIMITED` (on add/update only).

## Checkout and orders — Phases 4 and 5 (implemented)
Customer accounts only (admins `403`). The API computes every price, fee and total from the catalogue, the cart and store settings. Both `POST /checkout/preview` and `POST /orders` accept an optional `voucherCode` (4–20 letters/digits, case-insensitive) since Phase 6. The preview returns `voucher: { code, description, discountCentavos } | null` and reports a bad code as a problem (`VOUCHER_INVALID`, `VOUCHER_NOT_STARTED`, `VOUCHER_EXPIRED`, `VOUCHER_MIN_SUBTOTAL` with `minSubtotalCentavos`, `VOUCHER_LIMIT_REACHED`); placing an order with such a code → `409` with that code. The voucher is redeemed inside the placement transaction (total and per-customer limits are race-free) and given back when the order is cancelled. Order responses include `voucher: { code, discountCentavos } | null`.

| Method & path | Role | Request | Notes |
|---|---|---|---|
| `POST /checkout/preview` | 👤 | `{ addressId?, paymentMethod? (cod\|online), paymentChannel? (gcash\|maya) }` | `{ lines, subtotalCentavos, discountCentavos, shippingFeeCentavos, totalCentavos, currency, freeShippingThresholdCentavos, availablePaymentMethods: [{ method, available, reason, code?, limitCentavos?, channels? }], problems: [{ code, message, variantId?, available? }] }`. No writes. Online is available when a gateway is configured, the admin enabled it, and the total is ₱1–₱100,000 (else `code: ONLINE_LIMIT_EXCEEDED`). Problems: `CART_EMPTY`, `PRODUCT_UNAVAILABLE`, `OUT_OF_STOCK`, `ADDRESS_NOT_FOUND`, `COD_LIMIT_EXCEEDED`, `ONLINE_LIMIT_EXCEEDED`, `PAYMENT_METHOD_UNAVAILABLE`, `PAYMENT_CHANNEL_REQUIRED` (online without a channel) |
| `POST /orders` | 👤 | Header `Idempotency-Key: <uuid>` (required, else `400`). Body `{ addressId, paymentMethod, paymentChannel? (required for online), customerNote? (≤ 500), expectedTotalCentavos }` | `201 { data: { order, payment } }`; `payment` is `null` for COD. Uses the current cart and empties it. **`expectedTotalCentavos`** is the total the customer confirmed; if the server total differs → `409 PRICE_CHANGED` (nothing written). Any checkout problem → `409` with that problem's code and `details.problems`. Same key + same body → `200` with the same order (also for concurrent duplicates); same key + different body → `409 IDEMPOTENCY_KEY_REUSED`. COD: status `placed`, sends the order confirmation email (a failed email never undoes the order). Online: status `pending_payment`, `paymentDueAt` = now + hold minutes, stock taken, and `payment: { id, status, channel, amountCentavos, currency, checkoutUrl, expiresAt }` — the client sends the customer to `checkoutUrl`. If the gateway could not be reached the order still exists with `paymentStatus: failed` and `payment.status: failed`; the customer retries with `payment-attempts`. The confirmation email is sent when the payment is verified |
| `GET /orders` | 👤 | `?page&limit (default 10, max 50)` | Own orders, newest first: `{ orderNumber, status, paymentStatus, paymentMethod, totalCentavos, currency, itemCount, lineCount, firstItem: { productName, imageUrl }, placedAt }` |
| `GET /orders/:orderNumber` | 👤 | — | `{ orderNumber, status, paymentStatus, paymentMethod, paymentChannel, items[], subtotalCentavos, discountCentavos, shippingFeeCentavos, totalCentavos, currency, shippingAddress, customerNote, shipment, cancellation, timeline: [{ status, paymentStatus, at, by: customer\|admin\|system, note }], canCancel, placedAt, paymentDueAt (only while pending_payment), payment (latest online attempt or null; `checkoutUrl` only while it is open) }`. Admin notes and internal keys are never included. Someone else's order → `404`; malformed number → `400` |
| `POST /orders/:orderNumber/cancel` | 👤 | `{ reason? (≤ 500) }` | Only from `pending_payment`/`placed`, else `409 INVALID_STATE_TRANSITION`. Returns the order; stock comes back once. An unpaid online order gets `paymentStatus: expired` and its open checkout is closed |
| `POST /orders/:orderNumber/payment-attempts` | 👤 | — | **Implemented (Phase 5).** `201 { data: { payment } }`. Reuses the open checkout if there is one, otherwise opens a new one. Not `pending_payment` or not online → `409 INVALID_STATE_TRANSITION`; past `paymentDueAt` → `409 PAYMENT_WINDOW_CLOSED`; gateway unreachable → `502 PAYMENT_PROVIDER_UNAVAILABLE`. Idempotent by state: while another request is opening a checkout for the order (its attempt is `created`, under 60 s old) → `409 PAYMENT_ATTEMPT_IN_PROGRESS` and the gateway is not called; simultaneous requests are also limited to one new attempt by the unique `{ orderId, attemptNumber }` index. The client waits ~1.5 s and asks again (up to 4 times) |
| `POST /products/:productId/reviews` | 👤 | `{ orderNumber, rating (1–5), title? (≤ 100), body? (≤ 2000, plain text) }` | **Implemented (Phase 6).** `201`, status `pending` until an admin publishes it. Eligible only if that order is yours, delivered and contains the product → else `403 REVIEW_NOT_ELIGIBLE`; one review per product per order → `409 REVIEW_EXISTS`. `GET /orders/:orderNumber` adds `canReview` and `reviews: [{ productId, rating, status }]` |

## Payment webhooks — Phase 5 (implemented)
| Method & path | Role | Notes |
|---|---|---|
| `POST /payments/webhooks/:provider` | 🌐 (signature) | `:provider` is the configured provider key (`paymongo`, or `sandbox` in development); anything else → `404`. Raw body (≤ 256 kB), mounted before the JSON parser. `401 INVALID_SIGNATURE` and nothing stored when the signature is wrong; `200 { received: true }` when processed, duplicate, ignored, or rejected as invalid (unknown payment, amount/currency mismatch — recorded as a failed event and logged); `500` on unexpected error so the gateway retries. Not called by the SPA. PayMongo: register `https://<api>/api/v1/payments/webhooks/paymongo` for `checkout_session.payment.paid` |
| `GET /payments/sandbox/:sessionId` | 👤 | Development only (`PAYMENT_PROVIDER=sandbox`; not mounted otherwise). Own checkouts only, else `404`. `{ orderNumber, amountCentavos, currency, channel, status }` |
| `POST /payments/sandbox/:sessionId/complete` | 👤 | Development only. `{ outcome: paid\|failed }` → sends a signed sandbox webhook through the normal webhook handling; `{ orderNumber }` |

## Admin — 🛠 all routes
**Dashboard (Phase 6)**
- `GET /admin/dashboard` — **implemented.** `{ currency, today: { orders, salesCentavos }, last7Days: { orders, salesCentavos }, ordersByStatus, toProcess, refundsPending, unpaidCod: { count, totalCentavos }, pendingReviews, lowStock: { total, items (5) } }`. "Today" is the calendar day in Manila (UTC+8); sales exclude cancelled and `pending_payment` orders.

**Catalogue (Phase 2)**
| Method & path | Notes |
|---|---|
| `GET /admin/categories` | Full tree including hidden categories |
| `POST /admin/categories` | `{ name, slug?, description?, parentId?, isActive?, sortOrder? }` — slug generated from the name when omitted; one level of nesting (`409 CATEGORY_TOO_DEEP`) |
| `PATCH /admin/categories/:id` | Any of the create fields |
| `DELETE /admin/categories/:id` | Only when unused: `409 CATEGORY_HAS_CHILDREN` / `409 CATEGORY_IN_USE` (any product, including archived); otherwise deactivate it |
| `GET /admin/products` | `?q&status&category=<id>&page&limit` — `q` matches the name or an exact SKU; most recently edited first; `limit` default 20, max 100 |
| `POST /admin/products` | `{ name, categoryIds[1–5], description?, brand?, tags? }` → draft with a unique generated slug. **Changed:** no default variant is created automatically; a simple product gets its single variant through `POST …/variants` with empty `optionValues` |
| `GET /admin/products/:id` | Product with all variants (admin shape includes `stockOnHand`, `hasBeenOrdered`, `version`, `slugEditable`) |
| `PATCH /admin/products/:id` | `{ version, name?, slug?, description?, categoryIds?, brand? (null clears), tags? }` — stale `version` → `409 VERSION_CONFLICT`; `slug` only until first publication (`409 SLUG_LOCKED`) |
| `POST /admin/products/:id/status` | `{ status }` — draft→active/archived, active→archived, archived→active (else `409 INVALID_STATE_TRANSITION`). Activation requires ≥ 1 active variant and ≥ 1 image (`409 PRODUCT_INCOMPLETE`); first activation sets `publishedAt` |
| `POST /admin/products/:id/images` | multipart `image` (one file, ≤ 5 MB, JPEG/PNG/WebP checked from the bytes) and optional `alt` → storage adapter (Cloudinary in production). Max 10 (`409 IMAGE_LIMIT_REACHED`); the upload is deleted again if it cannot be attached |
| `PUT /admin/products/:id/images/order` | `{ imageIds }` — every image id exactly once; the first is the cover |
| `PATCH /admin/products/:id/images/:imageId` | `{ alt }` |
| `DELETE /admin/products/:id/images/:imageId` | **Changed:** addressed by the image id, not the storage public id. An active product keeps at least one image (`409 IMAGE_REQUIRED`) |
| `PUT /admin/products/:id/options` | `{ version, options: [{ name, values[] }] }` (0–3 options, 1–20 values each, unique case-insensitively, no `\|` or `=`). Free to change until variants exist; then values can only be added (`409 OPTIONS_LOCKED`). Returns the product; the client computes the missing combinations |
| `POST /admin/products/:id/variants` | `{ variants: [{ optionValues, sku, priceCentavos, compareAtPriceCentavos?, initialStock?, lowStockThreshold?, isActive? }] }` (1–200). Variants, `initial` movements (stock > 0), price range and audit entry commit in one transaction. `409 SKU_TAKEN` / `VARIANT_EXISTS` |
| `PATCH /admin/variants/:id` | `{ sku?, priceCentavos?, compareAtPriceCentavos? (null clears), lowStockThreshold?, isActive? }` — stock is not editable here (Phase 3 adjustments); `409 SKU_LOCKED` once ordered; `409 LAST_ACTIVE_VARIANT` when deactivating the only active variant of an active product |

**Inventory (Phase 3, implemented)**
| Method & path | Notes |
|---|---|
| `POST /admin/inventory/adjustments` | Header `Idempotency-Key: <uuid>` (required, else `400`; the admin form makes one per adjustment). `{ variantId, quantityDelta (non-zero integer), type: restock|adjustment, reason (3–300 chars) }`. A restock must be positive. Applied atomically with its movement record and an `inventory.adjusted` audit entry. `201 { data: { variant: { id, sku, stockOnHand }, movement } }`. Keys are per admin: same key + same body → `200` with the original `movement` and the variant's current stock, nothing applied again (also for concurrent duplicates); same key + different body → `409 IDEMPOTENCY_KEY_REUSED`; a refused request (e.g. `409 INSUFFICIENT_STOCK`) stores nothing, so its key can be retried. `409 INSUFFICIENT_STOCK` if it would go below 0; `404` unknown variant |
| `GET /admin/inventory/movements` | `?variantId&type&page&limit (default 50, max 100)`, newest first. Each: `{ id, variantId, productId, productName, sku, type, quantityDelta, stockAfter, reason, referenceType, referenceId, actorEmail, createdAt }` |
| `GET /admin/inventory/low-stock` | `?page&limit`. Active variants of non-archived products with `stockOnHand <= lowStockThreshold`, lowest stock first |

**Orders (Phase 6, implemented)**
| Method & path | Request | Notes |
|---|---|---|
| `GET /admin/orders` | `?status&paymentStatus&paymentMethod&q=<exact orderNumber or email prefix>&from&to&page&limit` | Newest first; summaries add `paymentChannel` and `customer: { name, email }` |
| `GET /admin/orders/:orderNumber` | — | Customer view plus `id`, `customer`, `adminNote`, `voucher`, `codCollection`, `shippingFeeAdjustments`, `refunds`, `customerCanCancel`, timeline `actorId`, `payments` (attempts) and the last 50 `audit` entries |
| `POST /admin/orders/:orderNumber/transitions` | `{ to, note? (≤ 500), courierName?, trackingReference?, collectedAmountCentavos? }` | `processing`←placed, `packed`←processing, `shipped`←packed/delivery_failed, `delivered`←shipped, `delivery_failed`←shipped, `returned`←delivery_failed; else `409 INVALID_STATE_TRANSITION` (also when someone else changed the order first). COD `delivered` requires `collectedAmountCentavos` equal to the total (`409 COLLECTION_AMOUNT_MISMATCH`) and sets `paymentStatus: collected`; COD `delivery_failed` sets `failed_collection`. `returned` restocks once; a paid order becomes `refund_pending`. The customer is notified |
| `POST /admin/orders/:orderNumber/cancel` | `{ reason (3–300, shown to the customer) }` | From `pending_payment`, `placed`, `processing`, `packed`. Restocks once, gives the voucher use back, closes open checkouts; paid → `refund_pending`, unpaid online → `expired` |
| `PATCH /admin/orders/:orderNumber/shipping-fee` | `{ shippingFeeCentavos, reason }` | COD, unpaid, `placed`–`packed` only, else `409 SHIPPING_FEE_LOCKED`. Recomputes the total and records the adjustment |
| `POST /admin/orders/:orderNumber/refunds` | `{ amountCentavos (≥ 1, ≤ total), providerReference (3–100), reason }` | Records a refund already made in the gateway dashboard. Only from `refund_pending` (else `409`); sets `refunded` |
| `PATCH /admin/orders/:orderNumber/note` | `{ adminNote (≤ 2000) \| null }` | Internal; never shown to customers |

**Customers, admins, vouchers, reviews, settings, audit (Phases 1, 4, 6)**
| Method & path | Notes |
|---|---|
| `GET /admin/customers` | `?q (name or email)&status=active\|inactive&page&limit`. Each: `{ id, name, email, phone, isActive, createdAt, lastLoginAt, orderCount, totalSpentCentavos }` (spent excludes cancelled and `pending_payment`) |
| `GET /admin/customers/:id` | Same plus `addresses` and the 10 most recent orders. Admin accounts → `404` |
| `POST /admin/customers/:id/status` | `{ isActive }` — audited; deactivating signs the customer out everywhere (sessions revoked) and blocks sign-in |
| `GET /admin/admins`, `POST /admin/admins` | List; create `{ name, email, password }` (`409 EMAIL_TAKEN`), audited. The seed script still works |
| `GET /admin/vouchers` | `?q&status=active\|inactive&page&limit` |
| `POST /admin/vouchers` | `{ code, description?, type: fixed\|percentage, amountCentavos (fixed), percentBasisPoints (percentage, 1–10000), maxDiscountCentavos?, minSubtotalCentavos?, startsAt?, endsAt?, usageLimit?, perUserLimit (default 1), isActive }` → `201`; `409 VOUCHER_CODE_TAKEN` |
| `GET /admin/vouchers/:id`, `PATCH /admin/vouchers/:id` | Same fields except `type`. Once used, code and discount cannot change (`409 VOUCHER_LOCKED`); limits, dates and `isActive` can |
| `GET /admin/reviews` | `?status=pending\|published\|rejected&page&limit` (pending oldest first) |
| `POST /admin/reviews/:id/moderate` | `{ status: published\|rejected, reason? (≤ 300) }`. Pending→published/rejected, rejected→published, published→rejected; else `409 INVALID_STATE_TRANSITION`. Recomputes the product rating in the same transaction; audited; the customer is notified |
| `GET /admin/store-settings`, `PATCH /admin/store-settings` | **Implemented (Phase 4).** `{ storeName, contactEmail, contactPhone, currency, shippingFeeCentavos, freeShippingThresholdCentavos (null = off), codEnabled, codMaxOrderTotalCentavos, onlinePaymentEnabled, onlinePaymentHoldMinutes, onlinePaymentConfigured, version, updatedAt }`. `PATCH` takes `version` plus any of `storeName, contactEmail, contactPhone, shippingFeeCentavos, freeShippingThresholdCentavos, codEnabled, codMaxOrderTotalCentavos, onlinePaymentEnabled, onlinePaymentHoldMinutes (10–120)`; stale `version` → `409 VERSION_CONFLICT`; enabling online payment while the server has no gateway (`onlinePaymentConfigured: false`) → `409 PAYMENT_PROVIDER_NOT_CONFIGURED`; audited as `settings.updated` |
| `GET /admin/audit-logs` | `?entityType&entityId&actorId&action&from&to&page&limit`, newest first. `{ id, actorId, actorEmail, action, entityType, entityId, summary, changes, createdAt }` (no IP hash or request ID) |

**Backup and restore (ADR-028)**
| Method & path | Request | Notes |
|---|---|---|
| `GET /admin/backup` | — | `{ maxFileBytes, restore: { state: idle\|running\|done\|failed, restoreId, phase: loading\|finishing\|swapping\|done, loaded, total, finishedAt, error, result, photos } }`. Poll it to follow a restore. `result`: `{ backupCreatedAt, counts, cancelledOrders, cancelledOrderCount, lostPayments, lostPaymentCount }`; `photos`: `{ state, missing: [{ productId, name }], missingCount, unknown }` |
| `POST /admin/backup/download` | `{ password }` | Gzipped JSON Lines. The connection breaks off when it fails halfway. Wrong password → `400 INVALID_PASSWORD`; 5 wrong tries per 15 min, shared with restore → `429`. Audited |
| `POST /admin/backup/check` | multipart `file` | Checks every record, changes nothing. `{ createdAt, tables: [{ name, label, now, backup }], wayBackProblem }` |
| `POST /admin/backup/restore` | multipart `password`, `confirm` = `RESTORE`, `file`, in this order | `202 { restoreId }`; runs in the background and checks the file again first. A second restore → `423`. Audited |

A refused file → `422` with a message for people: `BACKUP_EMPTY`, `NOT_A_BACKUP`, `BACKUP_DAMAGED`, `BACKUP_OTHER_APP`, `BACKUP_TOO_NEW`, `BACKUP_UNKNOWN_TABLE`, `BACKUP_DUPLICATE`, `BACKUP_BROKEN_LINK`, `BACKUP_INVALID_RECORD`, `BACKUP_ADMIN_CONFLICT`, `BACKUP_TOO_LARGE`, `BACKUP_LINE_TOO_LONG`. An upload over `maxFileBytes` → `413`. A restore that fails later reports its reason in `restore.error` (e.g. `DATABASE_FULL`, `RESTORE_FAILED`, `RESTORE_INTERRUPTED`), and the data is as before.
