# Architecture

## High-level
`React/Vite customer + admin SPA` → `Express REST API /api/v1` → `MongoDB Atlas`
External adapters: payment gateway, Cloudinary image storage, optional email/SMS provider.

## Backend: modular monolith
Each domain module owns routes, controller, validation, service and model/repository concerns. Suggested modules: auth, users, catalog, categories, carts, wishlists, addresses, orders, payments, inventory, promotions, reviews, notifications, store-settings and audit-logs.

Controllers handle HTTP concerns only. Services enforce business rules. Models define persistence constraints. External integrations sit behind adapters.

## Future multi-vendor seam
Keep product, order, payment and inventory domain logic independent from UI and provider code. Keep store-wide settings isolated. Use explicit service interfaces and avoid hardcoding merchant identity in business logic. When multi-vendor is actually approved, plan a versioned data migration and domain redesign for seller ownership, order splitting, seller permissions, settlement and disputes. Do not add these capabilities now.

## Checkout sequence
1. Client submits item/variant IDs, quantities, address ID or validated address, payment method and voucher code.
2. API loads authoritative product/variant prices and availability.
3. API validates address, voucher and shipping policy.
4. API calculates subtotal, discount, shipping and total in centavos.
5. API creates a pending order snapshot and reserves/decrements stock atomically according to the chosen inventory policy.
6. COD: mark payment as `pending_collection` / `unpaid` and order as `placed` (or awaiting confirmation if admin review is required).
7. Online: create gateway payment session/reference through adapter; persist provider reference and pending state.
8. Gateway webhook signature is verified; event is deduplicated; payment and order state transition is applied idempotently.
9. Admin processes fulfillment and updates shipment/order timeline.

## Inventory policy
Choose and document either reservation with expiry or immediate decrement at successful order placement. For v1, a straightforward atomic decrement on confirmed order placement is acceptable, with restock on eligible cancellation. Use a transaction for order + stock + inventory movement. Prevent overselling with a conditional update requiring sufficient stock.

## Order lifecycle (suggested)
`pending_payment` → `placed` → `processing` → `packed` → `shipped` → `delivered`
Alternative terminal/exception states: `cancelled`, `payment_failed`, `refund_pending`, `refunded`, `on_hold`.
Do not conflate order status with payment status.

## Payment lifecycle
COD: `unpaid` → `collected` (or `failed_collection`).
Online: `pending` → `paid` / `failed` → `refund_pending` → `refunded`.
Actual provider states must be mapped through a documented adapter; never accept client claims as proof of payment.

## Shipping
Admin-managed manual shipping fee. Store fee and method in the order snapshot. Admin fulfillment updates status and optional tracking text/reference manually. No courier API in v1.
