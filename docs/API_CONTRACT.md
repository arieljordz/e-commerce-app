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
| 400 | `INVALID_UPLOAD` | Multipart request without exactly one file in the `image` field |
| 413 | `PAYLOAD_TOO_LARGE` | Body over 100 KB (image uploads have their own limit) |
| 413 | `FILE_TOO_LARGE` | Image over 5 MB |
| 415 | `UNSUPPORTED_IMAGE_TYPE` | File bytes are not JPEG, PNG or WebP (declared type and file name are ignored) |
| 429 | `RATE_LIMITED` | Rate limit hit; `Retry-After` header set |

---

## Operations
| Method & path | Role | Notes |
|---|---|---|
| `GET /health` | 🌐 | `200 { data: { status: "ok", database, uptimeSeconds } }`. **Implemented.** |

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
| `GET /me/notifications` | 👤 | `?page&limit&unread=true` | `meta.unreadCount` included. **Moved to Phase 6** (with admin status changes, which produce most notifications) |
| `POST /me/notifications/read` | 👤 | `{ ids: [...] }` or `{ all: true }` | `204`. Phase 6 |

## Catalogue (public) — Phase 2 (implemented)
| Method & path | Role | Request | Notes |
|---|---|---|---|
| `GET /categories` | 🌐 | — | Active tree `[{ id, name, slug, description, parentId, isActive, sortOrder, children }]` sorted by `sortOrder` then name. A hidden parent hides its children. Cached 60 s |
| `GET /products` | 🌐 | `?q&category=<slug>&minPrice&maxPrice&sort=relevance\|newest\|price_asc\|price_desc\|name&page&limit` | Active products only; `category` includes its subcategories; `minPrice`/`maxPrice` are **whole pesos** and match overlapping price ranges; default sort `relevance` with `q`, else `newest`; `limit` default 24, max 60. Cards: `{ id, slug, name, brand, image, priceMinCentavos, priceMaxCentavos, compareAtPriceCentavos, currency, ratingAverage, ratingCount, available }` (`compareAtPriceCentavos` of the cheapest active variant) |
| `GET /products/:slug` | 🌐 | — | Card fields plus `description, tags, images[{ id, url, alt }], options, categories[{ id, name, slug }]` and active variants `{ id, sku, optionValues, priceCentavos, compareAtPriceCentavos, currency, available, lowStock }`. Exact stock counts are not exposed; `lowStock` is true when in stock and ≤ threshold. Drafts and archived products return 404 |
| `GET /products/:slug/reviews` | 🌐 | `?page&limit` | Published reviews only |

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
Customer accounts only (admins `403`). The API computes every price, fee and total from the catalogue, the cart and store settings. `voucherCode` is not accepted yet (Phase 6).

| Method & path | Role | Request | Notes |
|---|---|---|---|
| `POST /checkout/preview` | 👤 | `{ addressId?, paymentMethod? (cod\|online), paymentChannel? (gcash\|maya) }` | `{ lines, subtotalCentavos, discountCentavos, shippingFeeCentavos, totalCentavos, currency, freeShippingThresholdCentavos, availablePaymentMethods: [{ method, available, reason, code?, limitCentavos?, channels? }], problems: [{ code, message, variantId?, available? }] }`. No writes. Online is available when a gateway is configured, the admin enabled it, and the total is ₱1–₱100,000 (else `code: ONLINE_LIMIT_EXCEEDED`). Problems: `CART_EMPTY`, `PRODUCT_UNAVAILABLE`, `OUT_OF_STOCK`, `ADDRESS_NOT_FOUND`, `COD_LIMIT_EXCEEDED`, `ONLINE_LIMIT_EXCEEDED`, `PAYMENT_METHOD_UNAVAILABLE`, `PAYMENT_CHANNEL_REQUIRED` (online without a channel) |
| `POST /orders` | 👤 | Header `Idempotency-Key: <uuid>` (required, else `400`). Body `{ addressId, paymentMethod, paymentChannel? (required for online), customerNote? (≤ 500), expectedTotalCentavos }` | `201 { data: { order, payment } }`; `payment` is `null` for COD. Uses the current cart and empties it. **`expectedTotalCentavos`** is the total the customer confirmed; if the server total differs → `409 PRICE_CHANGED` (nothing written). Any checkout problem → `409` with that problem's code and `details.problems`. Same key + same body → `200` with the same order (also for concurrent duplicates); same key + different body → `409 IDEMPOTENCY_KEY_REUSED`. COD: status `placed`, sends the order confirmation email (a failed email never undoes the order). Online: status `pending_payment`, `paymentDueAt` = now + hold minutes, stock taken, and `payment: { id, status, channel, amountCentavos, currency, checkoutUrl, expiresAt }` — the client sends the customer to `checkoutUrl`. If the gateway could not be reached the order still exists with `paymentStatus: failed` and `payment.status: failed`; the customer retries with `payment-attempts`. The confirmation email is sent when the payment is verified |
| `GET /orders` | 👤 | `?page&limit (default 10, max 50)` | Own orders, newest first: `{ orderNumber, status, paymentStatus, paymentMethod, totalCentavos, currency, itemCount, lineCount, firstItem: { productName, imageUrl }, placedAt }` |
| `GET /orders/:orderNumber` | 👤 | — | `{ orderNumber, status, paymentStatus, paymentMethod, paymentChannel, items[], subtotalCentavos, discountCentavos, shippingFeeCentavos, totalCentavos, currency, shippingAddress, customerNote, shipment, cancellation, timeline: [{ status, paymentStatus, at, by: customer\|admin\|system, note }], canCancel, placedAt, paymentDueAt (only while pending_payment), payment (latest online attempt or null; `checkoutUrl` only while it is open) }`. Admin notes and internal keys are never included. Someone else's order → `404`; malformed number → `400` |
| `POST /orders/:orderNumber/cancel` | 👤 | `{ reason? (≤ 500) }` | Only from `pending_payment`/`placed`, else `409 INVALID_STATE_TRANSITION`. Returns the order; stock comes back once. An unpaid online order gets `paymentStatus: expired` and its open checkout is closed |
| `POST /orders/:orderNumber/payment-attempts` | 👤 | — | **Implemented (Phase 5).** `201 { data: { payment } }`. Reuses the open checkout if there is one, otherwise opens a new one. Not `pending_payment` or not online → `409 INVALID_STATE_TRANSITION`; past `paymentDueAt` → `409 PAYMENT_WINDOW_CLOSED`; gateway unreachable → `502 PAYMENT_PROVIDER_UNAVAILABLE` |
| `POST /products/:productId/reviews` | 👤 | `{ orderNumber, rating, title?, body? }` | Phase 6. Eligible only if that order is delivered and contains the product → else `403 REVIEW_NOT_ELIGIBLE`; duplicate → `409 REVIEW_EXISTS` |

## Payment webhooks — Phase 5 (implemented)
| Method & path | Role | Notes |
|---|---|---|
| `POST /payments/webhooks/:provider` | 🌐 (signature) | `:provider` is the configured provider key (`paymongo`, or `sandbox` in development); anything else → `404`. Raw body (≤ 256 kB), mounted before the JSON parser. `401 INVALID_SIGNATURE` and nothing stored when the signature is wrong; `200 { received: true }` when processed, duplicate, ignored, or rejected as invalid (unknown payment, amount/currency mismatch — recorded as a failed event and logged); `500` on unexpected error so the gateway retries. Not called by the SPA. PayMongo: register `https://<api>/api/v1/payments/webhooks/paymongo` for `checkout_session.payment.paid` |
| `GET /payments/sandbox/:sessionId` | 👤 | Development only (`PAYMENT_PROVIDER=sandbox`; not mounted otherwise). Own checkouts only, else `404`. `{ orderNumber, amountCentavos, currency, channel, status }` |
| `POST /payments/sandbox/:sessionId/complete` | 👤 | Development only. `{ outcome: paid\|failed }` → sends a signed sandbox webhook through the normal webhook handling; `{ orderNumber }` |

## Admin — 🛠 all routes
**Dashboard (Phase 6)**
- `GET /admin/dashboard` — today/7-day order counts and sales, orders by status, low-stock SKUs, pending reviews, unpaid COD total.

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
| `POST /admin/inventory/adjustments` | `{ variantId, quantityDelta (non-zero integer), type: restock|adjustment, reason (3–300 chars) }`. A restock must be positive. Applied atomically with its movement record and an `inventory.adjusted` audit entry. `201 { data: { variant: { id, sku, stockOnHand }, movement } }`. `409 INSUFFICIENT_STOCK` if it would go below 0; `404` unknown variant |
| `GET /admin/inventory/movements` | `?variantId&type&page&limit (default 50, max 100)`, newest first. Each: `{ id, variantId, productId, productName, sku, type, quantityDelta, stockAfter, reason, referenceType, referenceId, actorEmail, createdAt }` |
| `GET /admin/inventory/low-stock` | `?page&limit`. Active variants of non-archived products with `stockOnHand <= lowStockThreshold`, lowest stock first |

**Orders (Phase 6)**
| Method & path | Request | Notes |
|---|---|---|
| `GET /admin/orders` | `?status&paymentStatus&paymentMethod&q=<orderNumber or email>&from&to&page&limit` | |
| `GET /admin/orders/:orderNumber` | — | Includes `adminNote`, payment attempts, audit entries |
| `POST /admin/orders/:orderNumber/transitions` | `{ to, note?, courierName?, trackingReference?, collectedAmountCentavos? }` | Allowed transitions per ARCHITECTURE §6.3, else `409 INVALID_STATE_TRANSITION` |
| `POST /admin/orders/:orderNumber/cancel` | `{ reason }` | Restocks; paid online → `refund_pending` |
| `PATCH /admin/orders/:orderNumber/shipping-fee` | `{ shippingFeeCentavos, reason }` | COD, unpaid, not shipped only |
| `POST /admin/orders/:orderNumber/refunds` | `{ amountCentavos, providerReference, reason }` | Records a manual refund |
| `PATCH /admin/orders/:orderNumber/note` | `{ adminNote }` | |

**Customers, admins, vouchers, reviews, settings, audit (Phases 1, 4, 6)**
| Method & path | Notes |
|---|---|
| `GET /admin/customers`, `GET /admin/customers/:id` | Profile, addresses, order summary |
| `POST /admin/customers/:id/status` | `{ isActive }` — deactivating revokes sessions |
| `GET/POST /admin/admins` | Create admin (Phase 6; seed script before that) |
| `GET/POST /admin/vouchers`, `GET/PATCH /admin/vouchers/:id` | Code and type immutable once used |
| `GET /admin/reviews` | `?status=pending` |
| `POST /admin/reviews/:id/moderate` | `{ status: published\|rejected, reason? }` |
| `GET /admin/store-settings`, `PATCH /admin/store-settings` | **Implemented (Phase 4).** `{ storeName, contactEmail, contactPhone, currency, shippingFeeCentavos, freeShippingThresholdCentavos (null = off), codEnabled, codMaxOrderTotalCentavos, onlinePaymentEnabled, onlinePaymentHoldMinutes, onlinePaymentConfigured, version, updatedAt }`. `PATCH` takes `version` plus any of `storeName, contactEmail, contactPhone, shippingFeeCentavos, freeShippingThresholdCentavos, codEnabled, codMaxOrderTotalCentavos, onlinePaymentEnabled, onlinePaymentHoldMinutes (10–120)`; stale `version` → `409 VERSION_CONFLICT`; enabling online payment while the server has no gateway (`onlinePaymentConfigured: false`) → `409 PAYMENT_PROVIDER_NOT_CONFIGURED`; audited as `settings.updated` |
| `GET /admin/audit-logs` | `?entityType&entityId&actorId&from&to&page&limit` |
