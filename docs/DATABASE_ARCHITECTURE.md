# MongoDB database architecture

> **Status: Approved 2026-12-01 (prompt 02).** Each collection is created in the phase that first needs it. Implemented: identity and audit collections (Phase 1); `categories`, `products`, `productVariants`, `inventoryMovements` (Phase 2); `carts`, `wishlists` and restock/adjustment movements (Phase 3); `addresses`, `orders`, `storeSettings` and order-driven movements (Phase 4); `payments`, `paymentEvents` (Phase 5); `vouchers`, `voucherUsages`, `reviews` and `notifications` (Phase 6).

## Conventions
- Money: integer centavos in fields ending `Centavos` (₱125.50 = `12550`), with `currency: "PHP"` on documents that carry prices or amounts. Validated as non-negative safe integers.
- Rates: basis points (`1000` = 10%).
- Timestamps: UTC `Date`. Mongoose `timestamps: true` (`createdAt`, `updatedAt`) unless noted.
- IDs: `ObjectId`; references are named `<thing>Id`.
- Strings are trimmed; codes (SKU, voucher) are stored upper-case; emails lower-case.
- Mongoose `strict: true`. Writable fields come only from zod request schemas.
- Append-only collections (`inventoryMovements`, `auditLogs`) have no update/delete code paths; their models reject `updateOne`/`deleteOne` via middleware. `paymentEvents` rows are never deleted by code (TTL only); only their processing fields (`processingStatus`, `attempts`, `processedAt`, `failureReason`) are updated.
- Every index below lists the query it serves. No other indexes are added without a measured query.
- Transactions require a replica set — all Atlas clusters qualify (ADR-008).

## Changes from the starter-kit schema
| Change | Reason |
|---|---|
| `productVariants.reservedStock` removed | Stock is decremented at placement (ADR-011); unpaid online orders hold stock by being `pending_payment` until they expire |
| Payment states removed from order status | Order and payment status are separate fields (ARCHITECTURE §6) |
| `orders.paymentChannel` added | Distinguish GCash from Maya |
| `addresses` kept as a separate collection (not embedded) | Address book CRUD and default flag with a partial unique index |
| `wishlists` stores product IDs | Product-level wishlist (BUSINESS_RULES) |
| New: `sessions`, `passwordResetTokens`, `voucherUsages` | Refresh rotation, reset tokens, race-free per-user voucher limits |
| `inventoryMovements.dedupeKey` added | Restock exactly once |
| `orders.idempotencyKey` + request hash | Idempotent order creation |

---

## Identity

### users (Phase 1)
| Field | Type | Rules |
|---|---|---|
| `email` | String | required, lower-case, valid email, max 254 |
| `name` | String | required, 1–100 |
| `phone` | String | optional, PH mobile `^(09\|\+639)\d{9}$` |
| `passwordHash` | String | required, `select: false`, never serialized |
| `role` | String | `customer` \| `admin`, default `customer` |
| `isActive` | Boolean | default `true` |
| `privacyConsentAt` | Date | required for customers (set at registration) |
| `passwordChangedAt`, `lastLoginAt` | Date | optional |

Indexes:
- `{ email: 1 }` unique — login, registration uniqueness.
- `{ role: 1, createdAt: -1 }` — admin customer list (newest first).

### sessions (Phase 1)
| Field | Type | Rules |
|---|---|---|
| `userId` | ObjectId → users | required |
| `familyId` | String (UUID) | required; shared by all rotations of one login |
| `tokenHash` | String | SHA-256 of the refresh token |
| `expiresAt` | Date | login time + 30 days (absolute) |
| `replacedAt`, `revokedAt`, `lastUsedAt` | Date | optional |
| `userAgent` | String | truncated to 200 |
| `ipHash` | String | HMAC of IP, never the raw IP |

Indexes:
- `{ tokenHash: 1 }` unique — refresh lookup.
- `{ expiresAt: 1 }` TTL (`expireAfterSeconds: 0`) — automatic cleanup.
- `{ userId: 1 }` — revoke all sessions (password reset, deactivation).
- `{ familyId: 1 }` — revoke a family on token reuse.

### passwordResetTokens (Phase 1)
`userId`, `tokenHash`, `expiresAt` (+30 min), `usedAt`.
Indexes: `{ tokenHash: 1 }` unique; `{ expiresAt: 1 }` TTL; `{ userId: 1 }` (invalidate older tokens when a new one is issued).

### addresses (Phase 4)
| Field | Type | Rules |
|---|---|---|
| `userId` | ObjectId | required |
| `label` | String | optional ("Home"), max 30 |
| `recipientName` | String | required, max 100 |
| `phone` | String | required, PH mobile |
| `line1` | String | required, max 150 (house no., street) |
| `line2` | String | optional, max 150 |
| `barangay`, `city`, `province`, `region` | String | required, max 100 |
| `postalCode` | String | `^\d{4}$` |
| `countryCode` | String | fixed `PH` |
| `isDefault` | Boolean | default `false` |

Max 10 per user (checked in the service).
Indexes:
- `{ userId: 1, isDefault: -1, createdAt: -1 }` — list a user's addresses, default first.
- `{ userId: 1 }` unique, **partial** on `{ isDefault: true }` — at most one default per user.

Free-text address fields for v1; a PSGC-based region/province/city picker can be added later without changing order snapshots.

---

## Catalogue

### categories (Phase 2)
`name` (1–60), `slug` (unique, `^[a-z0-9-]+$`), `description` (≤500), `parentId` (null or a top-level category — max depth 2), `isActive`, `sortOrder` (int).
Index: `{ slug: 1 }` unique. The collection is small; the full active tree is loaded and cached in memory for 60 s. The planned category `image` is deferred until a page shows category images.

### products (Phase 2)
| Field | Type | Rules |
|---|---|---|
| `name` | String | required, 1–150 |
| `slug` | String | unique, generated from name, editable while `draft` |
| `description` | String | ≤ 5000, plain text (rendered with line breaks; no HTML) |
| `categoryIds` | [ObjectId] | 1–5 |
| `brand` | String | optional, ≤ 60 |
| `tags` | [String] | ≤ 20, each ≤ 30, lower-case |
| `images` | [{ _id, publicId, url, alt }] | ≤ 10, kept in display order (array order replaces `sortOrder`; the first is the cover). The API addresses images by `_id` |
| `status` | String | `draft` \| `active` \| `archived` |
| `options` | [{ name, values: [String] }] | 0–3 options, each 1–20 values; empty = simple product |
| `priceMinCentavos`, `priceMaxCentavos` | Number | denormalized from active variants; maintained by the variant service |
| `currency` | String | `PHP` |
| `ratingAverage` (0–5, 1 decimal), `ratingCount` | Number | denormalized from published reviews |
| `publishedAt` | Date | set on first activation; freezes `slug` |
| `version` | Number | optimistic concurrency for detail, option and status changes |

Indexes:
- `{ slug: 1 }` unique — product detail.
- `{ status: 1, categoryIds: 1, publishedAt: -1 }` — category listing, newest.
- `{ status: 1, priceMinCentavos: 1 }` — listing sorted by price (also used descending).
- Text index `{ name: 'text', brand: 'text', tags: 'text' }`, weights 10/5/3 — search.

Products referenced by any order are never deleted, only `archived`.

### productVariants (Phase 2)
| Field | Type | Rules |
|---|---|---|
| `productId` | ObjectId | required |
| `sku` | String | required, upper-case `^[A-Z0-9-]{3,40}$`, **immutable once `hasBeenOrdered`** |
| `optionValues` | [{ name, value }] | must match the product's `options` exactly (one value per option) |
| `optionKey` | String | normalized, e.g. `color=red\|size=m`; `default` for simple products |
| `priceCentavos` | Number | required, > 0 |
| `compareAtPriceCentavos` | Number | optional, must be > `priceCentavos` |
| `currency` | String | `PHP` |
| `stockOnHand` | Number | integer ≥ 0; changed **only** by the inventory service |
| `lowStockThreshold` | Number | integer ≥ 0, default 5 |
| `isActive` | Boolean | inactive combinations can't be bought |
| `hasBeenOrdered` | Boolean | set on first order; locks `sku` and `optionValues` |
| `weightGrams` | Number | optional |
| `imagePublicId` | String | optional: which product image shows for this variant |

Indexes:
- `{ sku: 1 }` unique — SKU uniqueness, admin lookup.
- `{ productId: 1, optionKey: 1 }` unique — one variant per option combination; also serves "all variants of a product".

Stock invariant: `stockOnHand >= 0` always, enforced by conditional updates (`stockOnHand: { $gte: qty }`) and schema `min: 0`.

### inventoryMovements (`initial` from Phase 2; `restock`, `adjustment` from Phase 3; order types from Phase 4)
| Field | Type | Rules |
|---|---|---|
| `variantId`, `productId` | ObjectId | required |
| `sku` | String | snapshot |
| `type` | String | `initial` \| `restock` \| `adjustment` \| `order_placed` \| `order_cancelled` \| `return_received` |
| `quantityDelta` | Number | non-zero integer (negative for decrements) |
| `stockAfter` | Number | stock immediately after this movement |
| `referenceType` | String | `order` \| null |
| `referenceId` | ObjectId | the order, when applicable |
| `reason` | String | required for `adjustment` and `restock`, ≤ 300 |
| `actorId` | ObjectId | admin, or null for system/customer actions |
| `dedupeKey` | String | e.g. `order_cancelled:<orderId>:<variantId>` for order-driven types, or `adjustment:<adminId>:<Idempotency-Key>` for admin restocks/adjustments (ones made before idempotent adjustments have none) |
| `createdAt` | Date | no `updatedAt` (append-only) |

Indexes:
- `{ variantId: 1, createdAt: -1 }` — movement history of a SKU (admin).
- `{ createdAt: -1, _id: -1 }` — store-wide history, newest first (admin inventory page); a `type` filter is applied while walking it. Added in Phase 3; production builds it with `npm run db:sync-indexes -w server` (non-blocking on Atlas; rollback: drop the index).
- `{ referenceId: 1 }` partial on `referenceId` existing — movements of an order.
- `{ dedupeKey: 1 }` unique, partial on `dedupeKey` existing — a restock/decrement for an order line, or an admin adjustment with a given key, can only be recorded once. A concurrent duplicate adjustment fails on this index, so its transaction (including its `$inc`) rolls back.

The movement and the stock change are written in the same transaction. A decrement uses a conditional update (`stockOnHand >= amount`), so concurrent adjustments can never take stock below zero, and every movement's `stockAfter` matches the variant at that moment. Admin adjustments also write an `inventory.adjusted` audit log entry in the same transaction.

The low-stock list (`stockOnHand <= lowStockThreshold` via `$expr`) scans active variants; that is fine for a single-store catalogue and needs no index.

---

## Shopping

### carts (Phase 3)
`userId` (unique), `items: [{ variantId, productId, quantity (1–99), seenPriceCentavos, addedAt }]` (≤ 50 lines, one line per variant), `updatedAt`.
Index: `{ userId: 1 }` unique.
Prices are never taken from the cart: reading it re-prices every line from the variant. `seenPriceCentavos` is only the last price shown to the customer, kept so a `PRICE_CHANGED` warning is reported once; it is updated after reporting. Other warnings: `OUT_OF_STOCK`, `UNAVAILABLE`, `QUANTITY_REDUCED` (the stored quantity is lowered). The 50-line cap and one-line-per-variant rule are enforced with conditional updates, so concurrent adds cannot create duplicates or exceed the cap. Customer accounts only.

### wishlists (Phase 3)
`userId` (unique), `productIds: [ObjectId]` (≤ 100, no duplicates via `$addToSet`).
Index: `{ userId: 1 }` unique.

### vouchers (Phase 6, implemented)
| Field | Type | Rules |
|---|---|---|
| `code` | String | unique, upper-case `^[A-Z0-9]{4,20}$` |
| `description` | String | ≤ 200 (shown to customers) |
| `type` | String | `fixed` \| `percentage` |
| `amountCentavos` | Number | required if `fixed` |
| `percentBasisPoints` | Number | required if `percentage`, 1–10000 |
| `maxDiscountCentavos` | Number | optional cap for `percentage` |
| `minSubtotalCentavos` | Number | optional |
| `startsAt`, `endsAt` | Date | optional window |
| `usageLimit` | Number | optional total limit |
| `perUserLimit` | Number | default 1 |
| `usageCount` | Number | maintained atomically |
| `hasBeenUsed` | Boolean | set on first redemption; locks code, type and discount |
| `isActive` | Boolean | |
| `currency` | String | `PHP` |

Index: `{ code: 1 }` unique. (Admin list is small; sorted in memory.)

### voucherUsages (Phase 6)
`voucherId`, `userId`, `count`.
Index: `{ voucherId: 1, userId: 1 }` unique.

Race-free redemption inside the checkout transaction:
1. `Voucher.updateOne({ _id, isActive: true, $or: [{ usageLimit: null }, { $expr: { $lt: ['$usageCount', '$usageLimit'] } }] }, { $inc: { usageCount: 1 } })` — 0 matched → `VOUCHER_LIMIT_REACHED`.
2. `VoucherUsage.findOneAndUpdate({ voucherId, userId, count: { $lt: perUserLimit } }, { $inc: { count: 1 } }, { upsert: true })` — a duplicate-key error means the existing document is at the limit → `VOUCHER_LIMIT_REACHED`.

Cancellation (customer, admin or expiry) decrements both counters once, inside the same transaction as the guarded status change, so a use is never given back twice. Returned orders keep the use. Implementation note: step 1 also sets `hasBeenUsed: true`; the window and minimum are checked by `evaluate` in the same transaction.

---

## Orders and payments

### orders (Phase 4)
| Field | Type | Notes |
|---|---|---|
| `orderNumber` | String | `ORD-YYMMDD-XXXXXX` (6 random Crockford base-32 chars); regenerated on the rare duplicate-key error |
| `userId` | ObjectId | owner |
| `customerSnapshot` | { name, email, phone } | at placement |
| `items` | [OrderItem] | 1–50 lines, immutable after placement |
| `currency` | String | `PHP` |
| `subtotalCentavos` | Number | Σ line totals |
| `discountCentavos` | Number | ≤ subtotal |
| `shippingFeeCentavos` | Number | flat fee or 0 (free-shipping threshold); adjustable per BUSINESS_RULES |
| `totalCentavos` | Number | validator: `subtotal − discount + shipping` |
| `voucherSnapshot` | { voucherId, code, type, amountCentavos?, percentBasisPoints?, maxDiscountCentavos?, discountCentavos } | optional |
| `shippingAddressSnapshot` | full address copy | immutable |
| `paymentMethod` | String | `cod` \| `online` |
| `paymentChannel` | String | `gcash` \| `maya` \| null |
| `status` | String | see ARCHITECTURE §6.1 |
| `paymentStatus` | String | see ARCHITECTURE §6.2 |
| `paymentDueAt` | Date | online only: placedAt + hold minutes |
| `statusHistory` | [{ status, paymentStatus, at, actorType (`customer`\|`admin`\|`system`), actorId, note }] | customer-visible timeline |
| `shipment` | { courierName, trackingReference, shippedAt, deliveredAt } | free text, admin-entered |
| `shippingFeeAdjustments` | [{ fromCentavos, toCentavos, reason, actorId, at }] | |
| `codCollection` | { amountCentavos, collectedAt, actorId } | COD only |
| `refunds` | [{ amountCentavos, providerReference, reason, actorId, at }] | recorded manually by admin (Phase 6) |
| `cancellation` | { at, actorType, actorId, reason } | |
| `customerNote` | String | ≤ 500 |
| `adminNote` | String | ≤ 2000, never shown to customers |
| `idempotencyKey` | String | UUID from the client |
| `idempotencyRequestHash` | String | SHA-256 of the normalized request |
| `placedAt` | Date | |

OrderItem: `{ productId, variantId, sku, productName, variantLabel ("Red / M"), selectedOptions: [{ name, value }], imageUrl, unitPriceCentavos, compareAtPriceCentavos?, quantity, lineTotalCentavos }`.

Indexes:
- `{ orderNumber: 1 }` unique — detail lookup (customer and admin).
- `{ userId: 1, createdAt: -1 }` — customer order history.
- `{ userId: 1, idempotencyKey: 1 }` unique, partial on `idempotencyKey` existing — idempotent placement.
- `{ status: 1, createdAt: -1 }` — admin queue filtered by status.
- `{ paymentDueAt: 1 }` partial on `{ status: 'pending_payment' }` — expiry job.
- `{ createdAt: -1 }` — admin queue without a status filter, dashboard date ranges (Phase 6).
- `{ 'customerSnapshot.email': 1, createdAt: -1 }` — admin search by email prefix (Phase 6).

Order documents are never rebuilt from current catalogue data.

Phase 6 writes `voucherSnapshot`, `shippingFeeAdjustments`, `codCollection` and `refunds`; every admin change is a conditional update on the current `status`/`paymentStatus`. Phase 4 notes: a model validator enforces `subtotal = Σ lines` and `total = subtotal − discount + shipping`. Placement runs in one transaction: re-quote from the cart, compare with the customer's `expectedTotalCentavos`, decrement each variant with a conditional update (`isActive`, `stockOnHand >= quantity`) and mark it `hasBeenOrdered`, insert `order_placed` movements (`dedupeKey order_placed:<orderId>:<variantId>`), create the order, empty the cart. Concurrent orders for the last units conflict on the variant document; the transaction retries and the loser gets `OUT_OF_STOCK`. Customer cancellation is a conditional update on the current status plus `order_cancelled` movements, each recorded once by its `dedupeKey`.

Rollback for Phase 4: the new collections can be dropped; product variants keep `hasBeenOrdered` (harmless) and the `order_placed`/`order_cancelled` movements stay in the ledger, which must keep matching stock.

### payments (Phase 5, implemented)
One document per checkout attempt (an order can have several after retries).

| Field | Type | Notes |
|---|---|---|
| `orderId` | ObjectId | |
| `attemptNumber` | Number | 1, 2, 3… per order: the count of the order's attempts + 1, from the same read that allowed a new attempt; placement always uses 1. Absent on attempts created before this field (they still count) |
| `provider` | String | `paymongo` \| `sandbox` |
| `channel` | String | `gcash` \| `maya` |
| `amountCentavos`, `currency` | | must equal the order total at creation |
| `status` | String | `created` \| `pending` \| `paid` \| `failed` \| `expired` \| `cancelled` |
| `providerPaymentId` | String | gateway checkout/intent ID |
| `providerReference` | String | optional human reference |
| `checkoutUrl` | String | |
| `expiresAt`, `paidAt`, `lastEventAt` | Date | |
| `failure` | { code, message } | provider text, truncated |

Indexes:
- `{ provider: 1, providerPaymentId: 1 }` unique, partial on `providerPaymentId` existing — webhook lookup.
- `{ orderId: 1, createdAt: -1 }` — attempts of an order.
- `{ orderId: 1, attemptNumber: 1 }` unique, partial on `attemptNumber` existing — two "Pay now" requests that both saw the same attempts use the same number, however far apart they write, and only one attempt (one gateway checkout) is created. No backfill: existing attempts have no number, so the partial index cannot conflict with them, and counting still gives the next number. Build: `npm run db:sync-indexes -w server` (a local API start also builds missing indexes on the shared database, ADR-022). Rollback: drop `orderId_1_attemptNumber_1`; the leftover field is harmless.

Never stored: card numbers, CVV, wallet credentials, full webhook payloads containing personal data.

### paymentEvents (Phase 5, implemented)
`provider`, `eventId`, `eventType`, `providerPaymentId`, `receivedAt`, `processedAt`, `processingStatus` (`received` \| `processed` \| `ignored` \| `failed`), `attempts`, `payloadDigest` (SHA-256), `failureReason`.
Indexes:
- `{ provider: 1, eventId: 1 }` unique — deduplicate deliveries.
- `{ receivedAt: 1 }` TTL 400 days — retention.

Rollback for Phase 5: set `PAYMENT_PROVIDER=none` (online payment disappears from checkout; existing `pending_payment` orders still expire because the job needs no gateway to cancel). The two collections can be dropped after open orders are settled; orders keep their snapshots.

---

## Engagement and operations

### reviews (Phase 6, implemented)
`productId`, `userId`, `orderId`, `rating` (1–5 integer), `title` (≤ 100), `body` (≤ 2000, plain text), `status` (`pending` \| `published` \| `rejected`), `moderation` { actorId, at, reason }.
Indexes:
- `{ orderId: 1, productId: 1 }` unique — one review per product per order.
- `{ productId: 1, status: 1, createdAt: -1 }` — published reviews on a product page.
- `{ status: 1, createdAt: 1 }` — moderation queue, oldest first.

Publishing or un-publishing recomputes the product's `ratingAverage`/`ratingCount` from published reviews.

### notifications (Phase 6, implemented)
`userId`, `type` (`order_status`, `payment`, `review`, `admin_alert`), `title` (≤ 120), `body` (≤ 500), `link` (app-relative path), `relatedEntityType`, `relatedEntityId`, `readAt` (`null` while unread), `createdAt`.
Indexes:
- `{ userId: 1, createdAt: -1 }` — notification list.
- `{ userId: 1, readAt: 1 }` — unread badge count and unread filter. **Changed:** MongoDB partial indexes cannot express `$exists: false`, so `readAt` is stored as `null` instead of being absent.
- `{ createdAt: 1 }` TTL 180 days.

Admin alerts (late or duplicate payment, amount mismatch) are sent to every active admin. Notifications are written after the business transaction commits and are best-effort: a failure is logged and never undoes the order change.

Rollback for Phase 6: the four new collections can be dropped (vouchers in use first: existing orders keep their `voucherSnapshot`); new order fields are optional and ignored by older code; product `ratingAverage`/`ratingCount` would keep their last values. Run `npm run db:sync-indexes -w server -- --dry-run` before production to review the new indexes (and the dropped draft partial index on notifications, which was never created).

### auditLogs (Phase 1+)
`actorId`, `actorEmail` (snapshot), `action` (dotted, e.g. `order.status_changed`, `inventory.adjusted`, `settings.updated`), `entityType`, `entityId`, `summary` (≤ 300), `changes` { before, after } — changed fields only, from an allow-list per action, `requestId`, `ipHash`, `createdAt`.
Indexes:
- `{ entityType: 1, entityId: 1, createdAt: -1 }` — history of one record.
- `{ createdAt: -1 }` — admin audit log page.
- `{ actorId: 1, createdAt: -1 }` — actions by one admin.
Retention: kept indefinitely in v1.

### storeSettings (Phase 4)
Implemented fields: `storeName`, `contactEmail`, `contactPhone`, `currency`, `shippingFeeCentavos`, `freeShippingThresholdCentavos`, `codEnabled`, `codMaxOrderTotalCentavos`, `onlinePaymentEnabled`, `onlinePaymentHoldMinutes`, `version`. The document is created with defaults on first read (upsert). `logo`, `supportHours`, `timezone` and `policyUrls` come later (Phase 6/7).

Singleton document with `_id: "store"`.
| Field | Default | Notes |
|---|---|---|
| `storeName`, `contactEmail`, `contactPhone`, `supportHours` | — | `storeName`: storefront and admin headers, footer, tab title and policy pages; contact details: policy pages. Not used in emails (sender name comes from `EMAIL_FROM`) |
| `logo` | — | `{ publicId, url }` |
| `currency` | `PHP` | fixed |
| `timezone` | `Asia/Manila` | display only; storage is UTC |
| `shippingFeeCentavos` | 0 (must be set before launch) | flat fee |
| `freeShippingThresholdCentavos` | null | off |
| `codEnabled` | true | |
| `codMaxOrderTotalCentavos` | 500000 | ₱5,000 |
| `onlinePaymentEnabled` | false | true once a gateway is configured |
| `onlinePaymentHoldMinutes` | 30 | 10–120 |
| `policyUrls` | { privacy, terms, returns, shipping } | |
| `version` | 0 | optimistic concurrency: updates must send the version they read |

No secrets are stored here.

### maintenance (ADR-028)
One document, `_id: "restore"`, written only by a restore: the lock with its heartbeat, the "ready" mark, progress and the last result. Not a Mongoose model and not in backups. No index beyond `_id`. During a restore there are also `restoretmp_<id>_<name>` collections; they replace the real ones or are removed, at the latest when the server starts.

### Backups and schema changes
An old backup must still restore after the schema changes (`server/src/modules/backup/backup.format.js`):
- New collection: add it to `TABLES` or to `NOT_BACKED_UP`. A test fails until you do.
- New optional field, or one with a default: nothing to do.
- New required field, a rename or any other change that old records do not pass: raise `FORMAT_VERSION` by 1 and add a function to `UPGRADES` that turns an old record into a new one.

---

## Transaction boundaries
| Operation | Documents changed together |
|---|---|
| Place order | variants (stock), products (status read), vouchers + voucherUsages, orders, inventoryMovements, carts, notifications |
| Cancel order / expire unpaid order | orders, variants, inventoryMovements, vouchers + voucherUsages, notifications |
| Mark returned | orders, variants, inventoryMovements |
| Apply payment webhook | payments, orders, paymentEvents, notifications |
| Admin stock adjustment | variants, inventoryMovements, auditLogs |
| Product/variant edit | products (price range), variants, auditLogs |
| Review moderation | reviews, products (rating), auditLogs |

Transactions use `session.withTransaction()`, which retries `TransientTransactionError` and unknown commit results. Inside a transaction: no external calls, no emails, at most a few dozen documents.

## Index management
- Development: Mongoose `autoIndex` builds indexes on startup.
- Production: `autoIndex` off (ADR-008). A `npm run db:sync-indexes -w server` script (added with the first model in Phase 1) runs `Model.syncIndexes()` for each model; it is run deliberately during deploy and prints what it would create/drop with a `--dry-run` flag first. It never drops collections.
- Rollback: indexes are additive; a bad index is dropped by name after review. No migration in this plan changes or deletes existing data, because no data exists yet.
