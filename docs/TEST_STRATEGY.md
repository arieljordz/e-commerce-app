# Test strategy

Recommended stack: Vitest + React Testing Library for client; Node test runner or Jest/Vitest + Supertest for API; Playwright for end-to-end. Choose one consistent stack and avoid duplicate frameworks.

## Critical backend tests
- Auth: password hashing, session/cookie flags, login throttling, reset token expiry.
- Authorization: guest denied, customer cannot access another customer's order/address, customer denied admin routes.
- Catalogue: inactive products hidden, variant validation, SKU uniqueness.
- Pricing: server-derived price, integer centavos, voucher limits, shipping fee calculation.
- Inventory: sufficient/insufficient stock, concurrent purchase, atomic decrement, cancellation restock exactly once.
- Orders: immutable snapshots, idempotent create, valid state transitions.
- Payments: valid/invalid signature, duplicate event, wrong amount/currency/reference, retry/out-of-order events.
- Admin: shipping fee change audit, status transition validation, inventory adjustment reason.

## Client tests
- Variant selection and unavailable options.
- Cart refresh and price/stock changes.
- Checkout method selection and totals display.
- Error/empty/loading states.
- Admin route and permission-aware navigation.

## E2E journeys
Implemented in Phase 7 as API journeys (`server/tests/journeys.test.js`): each runs through the real HTTP API, cookies and a MongoDB replica set in memory, with the sandbox gateway for online payment. No browser automation (decided in Phase 7); UI behaviour is covered by the client tests.

1. Guest browses and views a product.
2. Customer registers, chooses variant, adds to cart and checks out COD.
3. Customer checks order status.
4. Admin updates fulfillment and shipping reference.
5. Customer completes online sandbox payment and webhook confirms payment.
6. Unauthorized user attempts admin and cross-customer access.

Never use production payment credentials or production customer data in automated tests.
