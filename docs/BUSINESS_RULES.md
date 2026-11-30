# Business rules (v1)

Single source of truth for store policy. Status as of 2026-12-01: everything under **Confirmed** was decided by the store owner (directly or by accepting the proposed default). Store-configurable values are marked ⚙ — they live in `storeSettings`, are editable by admins, and every change is audit-logged.

## Confirmed

### Accounts
- Guests may browse only. Cart, wishlist and checkout require a customer account (ADR-009).
- Email verification is **not** required before checkout.
- No public admin sign-up. The first admin is created once with a command-line seed script; after that, admins can create other admins.
- Customer account-deletion requests are handled manually by an admin.
- Registration records consent to the privacy policy (Philippine Data Privacy Act).

### Shipping
- **One flat shipping fee nationwide** ⚙ (`shippingFeeCentavos`). Calculated by the server at checkout and snapshotted on the order; changing the setting affects only new orders.
- **Free-shipping threshold** ⚙: optional, **off by default**. When set, orders whose discounted item subtotal reaches it get a ₱0 fee.
- Per-order fee change: allowed only on an **unpaid COD order that has not shipped**; requires a reason; recorded in the audit log and order timeline. Never on paid orders.
- No courier integration. Admins enter tracking text/reference manually.

### Cash on Delivery
- Available for every shipping address the store accepts.
- **Maximum COD order total** ⚙: ₱5,000 (500000 centavos) by default. Above it, COD is not offered at checkout and the API rejects it.
- No separate confirmation step: an admin reviews each new order anyway when moving it from `placed` to `processing`, and can contact the customer or cancel at that point.
- Failed delivery/collection: payment is marked `failed_collection`; stock is returned **only when an admin confirms the parcel came back** (one restock movement, recorded once).

### Online payments (GCash/Maya)
- Prepaid at checkout through the chosen gateway (gateway not yet chosen — see Open).
- **Unpaid hold** ⚙: 30 minutes by default. An online order not confirmed paid by gateway webhook within the hold is cancelled automatically and its stock returned exactly once.
- A browser return/redirect is never proof of payment; only a verified webhook (or provider status lookup) is.

### Cancellation and refunds
- Customers may cancel their own order only **before an admin marks it `processing`**. Admins may cancel until it is shipped.
- Cancellation returns stock exactly once.
- Refunds for paid online orders are issued **manually in the gateway dashboard**, then recorded in the admin (refund amount, reference, reason). No gateway refund API in v1.

### Stock and inventory
- Stock is decremented **at order placement** (COD and online), inside the same transaction as the order and its inventory movements. Conditional update prevents overselling.
- No backorders or pre-orders: a variant with 0 available cannot be added to checkout.
- **Low-stock alert level** ⚙ per variant, shown in the admin.

### Products, variants and SKUs
- Up to **3 option types** per product (e.g. Size, Colour, Material).
- Each combination of option values is one SKU with its own price and stock. Admins generate the combinations and can deactivate any they don't sell.
- A product without options has one default SKU.
- SKU codes are unique and become immutable once the SKU appears in an order.
- Products referenced by orders are archived, never deleted.

### Pricing and tax
- Prices are **VAT-inclusive**; checkout shows no separate tax line.
- Official receipts/invoices are issued outside the app in v1.

### Vouchers
- Types: fixed amount or percentage (stored as basis points).
- Optional: minimum subtotal, maximum discount (percentage vouchers), start/end dates, total usage limit, per-customer usage limit.
- **One voucher per order**, no stacking. Applies to the item subtotal only, never to shipping.

### Reviews
- Only a customer with a **delivered** order containing the product may review it; one review per product per order.
- Rating 1–5 with optional title/body. Reviews start `pending` and are published only after admin approval.

### Audit
Every admin write is recorded in the audit log, including: product price/stock changes, inventory adjustments, order status changes, shipping fee changes (store setting and per-order), COD collection/failure, refunds recorded, vouchers, reviews moderation, admin creation and store settings.

### Notifications
- In-app notifications for order status changes.
- Email is required in v1 for password reset and order confirmation. Provider chosen at deployment; development prints emails to the console.

### Email delivery
- Sent through an `EmailProvider` adapter. Until a provider is chosen, a console driver prints emails in development; production email is configured at deployment (Phase 7) by adding one adapter and its secrets.
- Password reset is fully built and tested in Phase 1 against the console driver.

### Admins
- v1 starts with **one admin** (the store owner), created by the seed script.
- The screen for adding and removing admins is built in Phase 6. Until then, extra admins are added by running the seed script again.

## Open (blocks the phase noted)
| Question | Blocks |
|---|---|
| Payment gateway and business registration type — at the start of Phase 5, compare candidates using each provider's current official docs: GCash and Maya support, fees, settlement time, onboarding requirements for the business type (DTI sole proprietor / SEC corporation). Phases 1–4 (including COD checkout) do not depend on it. | Phase 5 |
| Email provider for production | Phase 7 (deployment) |

## Deferred (not in v1)
Guest checkout, courier API and live quotes, SMS, gateway refund API, voucher stacking and free-shipping vouchers, area-based shipping fees, COD area restrictions, loyalty points, bundles, digital products, backorders/pre-orders, multiple warehouses, in-app official receipts.
