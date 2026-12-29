# Order, payment and fulfillment flows

## Checkout invariants
- API recomputes every price, discount, shipping fee and total.
- API verifies product/variant is active and stock is sufficient.
- Client cannot set payment status or order status.
- Order stores immutable item and address snapshots.
- Checkout requests and gateway events are idempotent.

## COD
1. Customer chooses COD and confirms order.
2. API validates serviceability/business rules and shipping fee.
3. API creates order and decrements/reserves stock atomically.
4. Payment status remains `unpaid` or `pending_collection`.
5. Admin processes order.
6. On delivery/collection, authorized admin records collection; if collection fails, record failure and apply documented return/restock policy.

## GCash/Maya online payment
1. Customer chooses an online method exposed by configured gateway.
2. API creates pending order and payment attempt.
3. API calls configured gateway adapter and stores provider reference.
4. Client is redirected/opened to provider checkout URL.
5. Gateway sends webhook.
6. API verifies signature against raw request body as required by provider.
7. API deduplicates event ID, validates amount/currency/reference and applies transition once.
8. Client return URL is informational only; it is not proof of payment.

## Failure and retry
- Gateway creation failure: mark attempt failed; do not mark order paid.
- Customer retry ("Pay now", `POST /orders/:orderNumber/payment-attempts`): reuses an open (`pending`) checkout. While another request is still opening one (latest attempt `created`, under 60 s old) it answers `409 PAYMENT_ATTEMPT_IN_PROGRESS` without calling the gateway; the client waits, asks again and gets that checkout. Requests arriving at the same instant compete for the next `attemptNumber` (unique per order, and taken from the same read that allowed a new attempt), so at most one new attempt and one gateway checkout are created. An attempt stuck in `created` for over 60 s (server stopped mid gateway call; adapters time out at 15 s) is treated as abandoned and a new one may be opened.
- Duplicate webhook: return safe success after recognizing processed event.
- Out-of-order webhook: validate allowed transition; retrieve provider status if supported.
- Payment timeout: use reconciliation job/manual admin check; do not infer payment failure solely from browser closure.
- Cancellation after payment: follow refund policy and record refund state separately.

## Manual shipping
- Shipping fee is calculated/entered by server/admin according to store policy.
- Store `shippingFeeCentavos` and policy/method snapshot on order.
- Admin updates fulfillment timeline and optional tracking reference manually.
- Shipping fee is a flat store setting (BUSINESS_RULES.md). A per-order change is allowed only on an unpaid COD order that has not shipped, with a reason, and is audited. Fees on paid orders cannot be changed.
