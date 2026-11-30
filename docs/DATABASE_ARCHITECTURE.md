# MongoDB database architecture

All monetary fields are integer centavos (e.g. ₱125.50 = 12550) plus `currency: "PHP"`. Use UTC timestamps. Mongoose schemas should use strict validation and explicit writable fields.

## Collections

### users
`_id, name, email (normalized unique), passwordHash, role(customer|admin), phone, isActive, emailVerifiedAt, createdAt, updatedAt`
Never return passwordHash. Add indexes on normalized unique email and role/status only if queried.

### addresses
`_id, userId, recipientName, phone, line1, line2, barangay, city, province, region, postalCode, countryCode, isDefault, createdAt, updatedAt`
Index `{ userId: 1, isDefault: -1 }`. Verify address belongs to customer at checkout. Alternatively embed a bounded address list in users; choose one pattern, do not duplicate both.

### categories
`_id, name, slug, description, image, parentId, isActive, sortOrder`
Unique slug; index active/sort order. Keep hierarchy shallow for v1.

### products
`_id, name, slug, description, categoryIds[], images[], brand?, tags[], status(draft|active|archived), hasVariants, priceMinCentavos, priceMaxCentavos, currency, seo?, createdAt, updatedAt`
Unique slug; indexes for status/category and search strategy. Use Atlas Search for richer search if needed; otherwise implement bounded text search with documented limitations.

### productVariants
`_id, productId, sku (unique), optionValues[{name,value}], priceCentavos, compareAtPriceCentavos?, stockOnHand, reservedStock, isActive, weightGrams?, createdAt, updatedAt`
Index `{ productId: 1, isActive: 1 }`; unique SKU. For products without variants, create one default variant/SKU to keep inventory logic consistent. Stock must not be stored only on the product parent.

### carts
`_id, userId, items[{variantId, productId, quantity, addedAt}], updatedAt`
Unique userId. Revalidate active product, variant, price and stock at checkout.

### wishlists
`_id, userId, variantIds[] or productIds[], updatedAt`
Unique userId. Choose product-level wishlist unless variant choice is meaningful.

### orders
`_id, orderNumber (unique), userId, items[{productId, variantId, productName, sku, selectedOptions[], unitPriceCentavos, quantity, lineTotalCentavos, imageSnapshot}], subtotalCentavos, discountCentavos, shippingFeeCentavos, totalCentavos, currency, shippingAddressSnapshot, paymentMethod(cod|online), paymentStatus, orderStatus, voucherSnapshot?, customerNote?, adminNote?, fulfillment[{status,note,actorId,at}], trackingReference?, placedAt, createdAt, updatedAt`
Indexes: unique orderNumber; `{ userId: 1, createdAt: -1 }`; `{ orderStatus: 1, createdAt: -1 }`. Never rebuild historical line items from current product data.

### payments
`_id, orderId, provider, providerPaymentId, providerReference, amountCentavos, currency, status, checkoutUrl?, paidAt?, rawStatusCode?, createdAt, updatedAt`
Unique provider payment ID/reference as appropriate. Store only non-sensitive provider metadata. Never store card numbers, CVV or wallet credentials.

### paymentEvents
`_id, provider, eventId, eventType, receivedAt, processedAt?, processingStatus, payloadDigest, relatedPaymentId?, failureReason?`
Unique `{ provider: 1, eventId: 1 }` to deduplicate webhook deliveries. Avoid storing unnecessary raw PII payloads.

### inventoryMovements
`_id, variantId, productId, type(purchase|restock|adjustment|return|reservation|release), quantityDelta, referenceType, referenceId, reason, actorId, createdAt`
Append-only audit history. Index `{ variantId: 1, createdAt: -1 }` and reference lookup as needed.

### vouchers
`_id, code (normalized unique), type(fixed|percentage), value, minimumSubtotalCentavos?, maxDiscountCentavos?, startsAt, expiresAt, usageLimit?, perUserLimit?, usageCount, isActive`
Validate all limits on server and enforce redemption concurrency safely.

### reviews
`_id, productId, userId, orderId?, rating, title?, body?, status(pending|published|rejected), createdAt, updatedAt`
Unique rule should prevent duplicate review per eligible order item/user as appropriate.

### notifications
`_id, userId, type, title, body, readAt?, relatedEntityType?, relatedEntityId, createdAt`
Index `{ userId: 1, createdAt: -1 }`.

### auditLogs
`_id, actorId, action, entityType, entityId, safeMetadata, ipHash?, createdAt`
Append-only; never include secrets or full payment/customer sensitive payloads.

### storeSettings
One singleton document: `storeName, logo, contact, currency, timezone, shippingPolicy, supportDetails, updatedBy, updatedAt`. Protect writes to admins. Keep gateway secrets in environment/provider secret manager, not here.

## Important constraints
- Use transactions for order creation + inventory changes + movement records when supported by Atlas deployment.
- Conditional stock decrement must match `stockOnHand >= requestedQuantity`.
- Add idempotency keys for checkout/order creation and webhook processing.
- Use snapshots for product and address data on orders.
- Use soft archive for products referenced by historical orders.
- Add indexes based on observed queries and inspect query plans before adding many indexes.
