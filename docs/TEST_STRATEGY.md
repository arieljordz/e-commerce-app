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
Covered twice: as API journeys (`server/tests/journeys.test.js`), which run through the real HTTP API, cookies and a MongoDB replica set in memory, and as browser tests (below), which check that the pages and the API work together.

1. Guest browses and views a product.
2. Customer registers, chooses variant, adds to cart and checks out COD.
3. Customer checks order status.
4. Admin updates fulfillment and shipping reference.
5. Customer completes online sandbox payment and webhook confirms payment.
6. Unauthorized user attempts admin and cross-customer access.

## Browser tests (Playwright)
Added after Phase 7 (ADR-026). They live in `tests/e2e/` and run in Chromium.

- First time on a machine: `npx playwright install chromium`.
- Run all: `npm run test:e2e`. Interactive: `npm run test:e2e:ui`. One file or test: `npm run test:e2e -- checkout -g voucher`.
- After a failure: `npx playwright show-report` (trace and screenshot of each failed test).

How it works:
- `support/globalSetup.js` builds the client into `tests/e2e/dist` and starts `support/server.js`: the real Express app and the built store on http://localhost:4310, with an in-memory MongoDB replica set and the sandbox payment gateway.
- **It never reads `server/.env`**, which names the production database (ADR-022). All settings are written in `support/server.js`; keep it that way, and do not point these tests at a dev server or a deployed site.
- Each test creates its own products and customers (`support/fixtures.js`), so tests run in parallel and in any order. Prepare data through the API; use the pages for what the test is about.
- Find elements by role and label, as people do. Do not use CSS classes or fixed waits.
- Tests tagged `@mobile` also run at phone size, where the buy and checkout buttons sit in a bar at the bottom.
- `wakeUp.spec.js` is the only file that allows the service worker. It reaches the store through its own small proxy, which it can stop and start like a sleeping host without disturbing other tests.
- `backup.spec.js` restores a backup, which replaces all data. It is a project of its own that runs after the others; alone: `npx playwright test --project=backup --no-deps`.
- Rate limits are raised because all tests share one IP address; the real limits are covered by `server/tests/rateLimits.test.js`.

Never use production payment credentials or production customer data in automated tests.
