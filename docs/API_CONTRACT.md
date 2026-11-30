# API contract

> **Status: Approved 2026-12-01 (prompt 02).** Implemented so far: `GET /health` (Phase 0); auth and `/me` profile/password endpoints (Phase 1). Each endpoint gets concrete zod schemas and tests in the phase that builds it; this document is updated in the same change.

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
| 413 | `PAYLOAD_TOO_LARGE` | Body over 100 KB (image uploads have their own limit) |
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
| `GET /me/addresses` | 👤 | — | Default first |
| `POST /me/addresses` | 👤 | address fields, `isDefault?` | Max 10 → `409 ADDRESS_LIMIT` |
| `PATCH /me/addresses/:id` | 👤 | partial address | |
| `DELETE /me/addresses/:id` | 👤 | — | `204`. Past orders keep their snapshot |
| `POST /me/addresses/:id/default` | 👤 | — | Sets default atomically |
| `GET /me/notifications` | 👤 | `?page&limit&unread=true` | `meta.unreadCount` included |
| `POST /me/notifications/read` | 👤 | `{ ids: [...] }` or `{ all: true }` | `204` |

## Catalogue (public) — Phase 2
| Method & path | Role | Request | Notes |
|---|---|---|---|
| `GET /categories` | 🌐 | — | Active tree |
| `GET /products` | 🌐 | `?q&category=<slug>&minPrice&maxPrice&sort=newest\|price_asc\|price_desc\|name&page&limit` | Cards: `{ id, slug, name, image, priceMinCentavos, priceMaxCentavos, compareAt?, ratingAverage, ratingCount, available }` |
| `GET /products/:slug` | 🌐 | — | Product, options, active variants `{ id, sku, optionValues, priceCentavos, compareAtPriceCentavos, available, lowStock }`. Exact stock counts are not exposed; `lowStock` is true when ≤ threshold |
| `GET /products/:slug/reviews` | 🌐 | `?page&limit` | Published reviews only |

## Cart and wishlist — Phase 3
| Method & path | Role | Request | Notes |
|---|---|---|---|
| `GET /cart` | 👤 | — | Lines with live price/availability, `subtotalCentavos`, `warnings[]` |
| `POST /cart/items` | 👤 | `{ variantId, quantity }` | Adds to existing line; capped at available stock and 99 |
| `PATCH /cart/items/:variantId` | 👤 | `{ quantity }` | `0` removes |
| `DELETE /cart/items/:variantId` | 👤 | — | |
| `DELETE /cart` | 👤 | — | Clear |
| `GET /wishlist` | 👤 | — | Product cards |
| `PUT /wishlist/:productId` | 👤 | — | Idempotent add |
| `DELETE /wishlist/:productId` | 👤 | — | |

## Checkout and orders — Phase 4 (online payment parts Phase 5)
| Method & path | Role | Request | Notes |
|---|---|---|---|
| `POST /checkout/preview` | 👤 | `{ addressId, paymentMethod, paymentChannel?, voucherCode? }` | `{ lines, subtotalCentavos, discountCentavos, shippingFeeCentavos, totalCentavos, availablePaymentMethods, problems[] }`. No writes |
| `POST /orders` | 👤 | Header `Idempotency-Key: <uuid>` (required). Body `{ addressId, paymentMethod, paymentChannel?, voucherCode?, customerNote? }` | `201 { data: { order, payment? } }`. Uses the current cart. Replay with same key → `200` same order |
| `GET /orders` | 👤 | `?page&limit` | Own orders, newest first |
| `GET /orders/:orderNumber` | 👤 | — | Full order with timeline |
| `POST /orders/:orderNumber/cancel` | 👤 | `{ reason? }` | Only `pending_payment`/`placed` → else `409 INVALID_STATE_TRANSITION` |
| `POST /orders/:orderNumber/payment-attempts` | 👤 | — | Retry online payment while `pending_payment` and before `paymentDueAt`; returns `{ checkoutUrl }` |
| `POST /products/:productId/reviews` | 👤 | `{ orderNumber, rating, title?, body? }` | Phase 6. Eligible only if that order is delivered and contains the product → else `403 REVIEW_NOT_ELIGIBLE`; duplicate → `409 REVIEW_EXISTS` |

## Payment webhooks — Phase 5
| Method & path | Role | Notes |
|---|---|---|
| `POST /payments/webhooks/:provider` | 🌐 (signature) | Raw body. `401` bad signature; `200` processed or duplicate; `500` on unexpected error so the gateway retries. Not called by the SPA |

## Admin — 🛠 all routes
**Dashboard (Phase 6)**
- `GET /admin/dashboard` — today/7-day order counts and sales, orders by status, low-stock SKUs, pending reviews, unpaid COD total.

**Catalogue (Phase 2)**
| Method & path | Notes |
|---|---|
| `GET/POST /admin/categories`, `PATCH/DELETE /admin/categories/:id` | Delete only if no products use it, else `409 CATEGORY_IN_USE` |
| `GET /admin/products` | `?q&status&category&page&limit` |
| `POST /admin/products` | Creates `draft`; with no options a default variant is created |
| `GET/PATCH /admin/products/:id` | `PATCH` requires `version` |
| `POST /admin/products/:id/status` | `{ status }` — activation requires ≥ 1 active variant with a price and ≥ 1 image |
| `POST /admin/products/:id/images` | multipart upload (≤ 5 MB, jpeg/png/webp; type checked from file bytes) → Cloudinary |
| `DELETE /admin/products/:id/images/:publicId` | |
| `PUT /admin/products/:id/options` | Set options; returns variant combinations to create. Can't remove an option value used by an ordered variant |
| `POST /admin/products/:id/variants` | Create one or many (generated matrix) with sku, price, initial stock (writes `initial` movement) |
| `PATCH /admin/variants/:id` | price, compareAt, isActive, lowStockThreshold, sku (→ `409 SKU_LOCKED` once ordered) |

**Inventory (Phase 3)**
| Method & path | Notes |
|---|---|
| `POST /admin/inventory/adjustments` | `{ variantId, quantityDelta, type: restock\|adjustment, reason }` — reason required; can't go below 0 |
| `GET /admin/inventory/movements` | `?variantId&type&page&limit` |
| `GET /admin/inventory/low-stock` | Variants at or below threshold |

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
| `GET /admin/store-settings`, `PATCH /admin/store-settings` | `PATCH` requires `version` |
| `GET /admin/audit-logs` | `?entityType&entityId&actorId&from&to&page&limit` |
