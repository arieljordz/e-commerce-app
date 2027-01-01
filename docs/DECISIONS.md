# Architecture decision records

Record important choices here using: Context / Decision / Alternatives / Consequences / Date.

## ADR-001 — Single-store v1
Decision: One store, one admin operating context, customer storefront and admin dashboard. No seller accounts or seller-specific operations.
Reason: Ship a manageable first release while preserving clean modular boundaries.

## ADR-002 — Modular monolith
Decision: One Express API with domain modules.
Reason: Simpler deployment and operations than microservices for the initial scale.

## ADR-003 — Money in integer centavos
Decision: Store all PHP money as integer centavos.
Reason: Avoid floating-point rounding errors.

## ADR-004 — Product variant as stock unit
Decision: Every sellable item maps to a SKU/variant record, including a default variant for simple products.
Reason: Consistent stock and checkout logic.

## ADR-005 — Payment provider adapter
Decision: COD plus online methods through a selected gateway adapter. Gateway selection remains an explicit business decision.
Reason: GCash/Maya support, fees, onboarding and API details depend on provider and merchant eligibility.

## ADR-006 — Manual shipping and fulfillment
Decision: Store-managed shipping fee and admin-updated fulfillment timeline; no courier API in v1.
Reason: Keep operations simple while validating demand.

## ADR-007 — Same-origin API through a Vercel rewrite (hosting superseded by ADR-025)
Context: v1 uses default domains (`*.vercel.app` client, `*.onrender.com` API). Calling the API cross-site would need `SameSite=None` cookies, which browsers increasingly block as third-party cookies.
Decision: The client calls a relative `/api/v1`. `client/vercel.json` rewrites `/api/*` to Render; Vite's dev proxy does the same locally. Auth cookies (Phase 1) will be first-party on the Vercel origin with `HttpOnly; Secure; SameSite=Lax`.
Alternatives: Direct cross-site calls with `SameSite=None` (fragile); custom domain with `shop.` / `api.` subdomains (best long-term; revisit when a domain is bought).
Consequences: The Render URL is committed in `vercel.json`. Requests pass two proxies, so `TRUST_PROXY` must be verified on staging. Webhooks still call Render directly.
Date: 2026-12-01

## ADR-008 — MongoDB Atlas dev cluster; controlled index builds (dev cluster superseded by ADR-022)
Decision: Local development uses an Atlas dev cluster (a replica set, so transactions behave as in production). Mongoose `autoIndex` is on outside production and off in production, where indexes are built by a deliberate deploy step.
Consequences: Developers need network access to Atlas. Automated tests in Phase 0 do not touch a database; tests that need transactions (Phase 3+) will use an in-memory replica set or a dedicated test database — decided when they are written.
Date: 2026-12-01

## ADR-009 — Account required for checkout
Decision: Guests may browse only. Cart, wishlist and checkout require a customer account.
Consequences: No guest/session cart and no guest order lookup. Carts are always keyed by `userId`.
Date: 2026-12-01

## ADR-010 — Tooling baseline
Decision: npm workspaces (`client`, `server`) in one repository; ESLint 10 flat config and Prettier at the root; Vitest for both client and server (Supertest for HTTP, Testing Library + jsdom for React); zod for request and environment validation; pino for structured logs with redaction; Tailwind CSS v4 via `@tailwindcss/vite` (no `tailwind.config.js`/`postcss.config.js`). Node `>=22.13`.
Alternatives considered: react-router 8 and jsdom 30+ need Node 22.22+; pinned to react-router 7 and jsdom 29 to match the current development machine (Node 22.18). Upgrade both after moving to a newer Node LTS.
Consequences: One lockfile; CI runs lint, format check, tests and build. Playwright for E2E is added in Phase 7.
Date: 2026-12-01

## ADR-011 — v1 business rules
Context: Product discovery (prompt 01) needed decisions that shape schema, checkout and operations.
Decision: Adopt the rules in `docs/BUSINESS_RULES.md`. Key points: flat nationwide shipping fee with optional free-shipping threshold; COD everywhere with a ₱5,000 default cap; stock decremented at order placement for all payment methods; unpaid online orders auto-cancel after 30 minutes; customer cancellation until `processing`; manual refunds via gateway dashboard; one non-stacking voucher per order on item subtotal; reviews only after delivery, admin-moderated.
Alternatives: Area-based shipping table and admin-entered per-order fees (rejected for v1; admin-entered fees would block online prepayment); reservation-with-expiry stock model (decrement + auto-cancel is simpler with the same customer outcome).
Consequences: `storeSettings` holds shippingFee, freeShippingThreshold, codMaxOrderTotal and onlinePaymentHoldMinutes. A scheduled job is needed in Phase 5 to cancel expired unpaid online orders. Area-based fees can be added later without changing order snapshots.
Date: 2026-12-01

## ADR-012 — Cookie sessions with rotating refresh tokens (Accepted)
Context: CLAUDE.md requires HttpOnly cookies and no long-lived credentials in browser storage.
Decision: 15-minute JWT access cookie plus an opaque 30-day refresh cookie stored hashed in `sessions`, rotated on every use with reuse detection that revokes the session family. `authenticate` reloads the user on each request so deactivation is immediate. CSRF defence: same-origin API, `SameSite=Lax`, `Origin` check on non-GET requests. Details: ARCHITECTURE §4.
Alternatives: Server-side session store only (simpler, but needs a lookup and store on every request anyway); long-lived JWT (cannot be revoked).
Consequences: One extra indexed read per authenticated request. Rate limits use an in-memory store, valid while the API runs as a single Render instance.
Date: 2026-12-01

## ADR-013 — Separate order and payment status; checkout orchestrator (Accepted)
Context: The starter-kit lifecycle mixed payment states (`payment_failed`, `refunded`) into order status, and placing an order needs carts, pricing, inventory, orders and payments together.
Decision: `orders.status` tracks fulfillment only; `orders.paymentStatus` tracks payment; payment attempts and webhook events live in `payments`/`paymentEvents`. A `checkout` module orchestrates order placement so `orders` never depends on `payments` (payments → orders only). All transitions are conditional updates on the current state. Details: ARCHITECTURE §3, §5, §6.
Consequences: Admin and customer UIs show two badges (order and payment). Late payments after expiry become `refund_pending` instead of silently reviving a cancelled order.
Date: 2026-12-01

## ADR-014 — MongoDB text index for product search (Accepted)
Decision: Use a weighted text index on name/brand/tags for v1 search.
Alternatives: Atlas Search (typo tolerance, autocomplete; extra index configuration and cost); regex search (no index use).
Consequences: Whole-word matches only. Swapping to Atlas Search later changes only the catalog service, not the API.
Date: 2026-12-01

## ADR-015 — Image storage adapter: local disk in development, Cloudinary in production (Accepted)
Context: Product images need durable hosting; Render's disk is wiped on every deploy, and no Cloudinary account exists yet for development.
Decision: A storage adapter with two methods (`upload`, `remove`). The `local` driver writes to `server/uploads/`, served at `/uploads`, for development only — the server refuses to start with it in production. The `cloudinary` driver calls Cloudinary's signed REST upload/destroy API with `fetch` (no SDK). Uploads go browser → API (multer, memory, 5 MB) → provider; the type is checked from the file bytes (JPEG/PNG/WebP, never SVG). The API uploads first, attaches with a conditional update, and deletes the upload if attaching fails.
Alternatives: Cloudinary Node SDK (heavier than needed for two calls); signed direct browser uploads (less API traffic, but the API could not check file contents before storing).
Consequences: Production needs `STORAGE_PROVIDER=cloudinary` and the Cloudinary secrets. A failed provider delete leaves an orphaned file (logged), never a broken product.
Date: 2026-12-01

## ADR-016 — Phase 2 dependencies: multer and TanStack Query (Accepted)
Decision: `multer` 2 (server) parses multipart image uploads into memory with size and count limits; it is maintained by the Express project and supports Express 5. `@tanstack/react-query` 5 (client) caches server state (catalogue, admin editor) with loading/error states and invalidation after mutations; it supports React 19.
Alternatives: `busboy` directly (more code for the same limits); hand-written fetch hooks (would re-implement caching, deduplication and invalidation).
Consequences: Server state lives in React Query; auth state stays in `AuthProvider`.
Date: 2026-12-01

## ADR-017 — Checkout confirms the total the customer saw (Accepted)
Context: Prices, stock and settings can change between the checkout preview and the click on "Place order". The order must use server prices, but the customer must never be charged a total they did not see.
Decision: `POST /orders` requires `expectedTotalCentavos` (the previewed total). The server re-quotes inside the placement transaction and refuses with `409 PRICE_CHANGED` (writing nothing) when the totals differ; the client then shows the fresh quote. Requests also carry an `Idempotency-Key` stored with a hash of the request, so retries and double clicks return the same order.
Alternatives: Silently charging the new total (surprises customers); locking prices at preview time (needs reservations and expiry).
Consequences: A price change during checkout costs the customer one extra click. Vouchers and notifications moved to Phase 6, where their admin screens are built.
Date: 2026-12-01

## ADR-018 — PayMongo Checkout Sessions for GCash and Maya (Accepted)
Context: Online payment must support GCash and Maya for a Philippine single-store merchant, without handling wallet credentials and without calling GCash/Maya directly.
Decision: Use PayMongo hosted Checkout Sessions (`payment_method_types` `gcash` or `paymaya`) behind the `PaymentProvider` adapter. Payment is confirmed only by the signed `checkout_session.payment.paid` webhook (HMAC-SHA256 over `timestamp.rawBody`, `te` in test mode and `li` in live mode) or by a session status lookup in the expiry job; the browser return is never trusted. One line item carries the server-computed order total. A local `sandbox` provider exercises the same webhook path in development and tests and is refused in production.
Alternatives: Xendit or Maya Business directly (comparable; PayMongo chosen by the owner); PayMongo Payment Intents (more client-side work for the same wallets).
Consequences: Merchant onboarding with PayMongo is required before live keys exist. Secrets live only in Render (`PAYMONGO_SECRET_KEY`, `PAYMONGO_WEBHOOK_SECRET`). Refunds stay manual in the PayMongo dashboard (ADR-011). Event types beyond `checkout_session.payment.paid` are acknowledged and ignored; reconciliation covers missed events.
Date: 2026-12-01

## ADR-019 — Admin operations, vouchers, reviews and in-app notifications (Accepted)
Context: Phase 6 lets admins change orders that customers, the payment webhook and the expiry job can also change, and adds vouchers with usage limits under concurrent checkouts.
Decision: Every admin order change is a conditional update on the expected state (a lost race answers `409`), restocks and voucher give-backs happen in the same transaction as the cancellation, and refunds are recorded manually after being made in the gateway dashboard. Vouchers are redeemed inside the order transaction with a conditional counter and a unique per-customer usage document. Reviews need a delivered order and admin approval; publishing recomputes the product rating in the same transaction. Notifications are in-app only, written after commit and best-effort; `readAt` is `null` while unread so a normal index serves the badge.
Alternatives: Optimistic version numbers on orders (the status itself is a sufficient guard); a voucher reservation step at preview (needs expiry handling); auto-published reviews (spam risk for a small store); email/SMS notifications now (no provider yet).
Consequences: Admins sometimes see "changed meanwhile" and reload. One voucher per order, no stacking. Email/SMS notifications can be added later behind the same service.
Date: 2026-12-01

## ADR-020 — SMTP email through nodemailer (Accepted)
Context: Password reset and order confirmation emails are required in v1 (BUSINESS_RULES). The store runs on default vercel.app/onrender.com domains, so providers that need a verified custom domain cannot email customers yet. The owner chose SMTP.
Decision: Add an `smtp` driver to the existing email adapter using `nodemailer` 10 (zero dependencies, maintained, supports Node 22). TLS is mandatory (implicit TLS on 465, required STARTTLS otherwise). The connection is verified once at startup; failures log only the SMTP code. Customer order-status emails are sent when a real provider is configured (`EMAIL_ORDER_UPDATES`), not awaited, best effort.
Alternatives: Brevo or Resend HTTP APIs (no dependency, but tie the code to one provider; Resend needs a custom domain); keeping console-only email (password reset would not work in production).
Consequences: Works with any SMTP account (Brevo SMTP relay, Gmail/Workspace app password, a host's mailbox). No sending queue: a failed email is logged, not retried. Deliverability depends on the account and, with a custom domain later, SPF/DKIM.
Date: 2026-12-01

## ADR-021 — Installable web app (PWA) without offline shopping (Accepted; page loading and VERSION superseded by ADR-027)
Context: The owner wants the store installable on phones and desktops. Prices, stock, carts, sessions and orders change constantly and are personal; serving them from a device cache risks wrong prices, oversold stock and data left on the device after sign-out.
Decision: A hand-written service worker (`client/public/sw.js`, registered in production builds only) precaches just an offline page and its assets. Page loads always go to the network and fall back to the offline page; API calls, other assets and other sites are never intercepted. Hashed assets keep relying on the browser cache (one year, `client/vercel.json`). The manifest gains id, scope, description and shortcuts; the storefront shows "Install app" when the browser offers installation, and both layouts show an offline notice.
Alternatives: `vite-plugin-pwa`/Workbox precaching the whole app (a new dependency for little gain, stale app shells after deploys, lockfile churn on Windows); caching catalogue API responses for offline browsing (stale prices and stock, against the server-authoritative pricing rule).
Consequences: Installable on Chrome, Edge and Android; Safari users use Share → Add to Home Screen (on iPhone and iPad "Install app" shows these steps; since 2026-12-31 the button is in the header menu as well as the footer). Nothing works offline beyond the offline page, by design. When the offline page or its assets change, bump `VERSION` in sw.js. No push notifications.
Date: 2026-12-02

## ADR-022 — Local development shares the production database; no committed env templates (Accepted)
Context: The owner wants local development and production to connect to the same (production) Atlas database, and removed the `client/.env.example` and `server/.env.example` templates.
Decision: `server/.env` (local) and Render both use the production `MONGODB_URI`. Because the data is shared: both use `STORAGE_PROVIDER=cloudinary` with the same folder (local storage would store laptop-only image URLs); `IP_HASH_SECRET` is the same in both; `ACCESS_TOKEN_SECRET` stays different; `PAYMENT_PROVIDER=sandbox` and `db:seed-sample` are not used. Production server values are kept locally in the git-ignored `server/.env.production` as a reference copy for Render. Env templates and the file layout live in `docs/ENVIRONMENT_VARIABLES.md` instead of `.env.example` files.
Alternatives: A separate Atlas development database (ADR-008: safe experiments, sandbox payments and sample data, at the cost of keeping two databases); keeping committed `.env.example` templates.
Consequences: Every local change is a live-store change. A local API (`NODE_ENV=development`) builds missing indexes in production on startup. The production database password and Cloudinary secret are stored on developer machines, so Atlas Network Access must allow those IPs and a leaked laptop means rotating them. `db:seed-sample` only guards on `NODE_ENV=production`, so it must not be run locally.
Date: 2026-12-06

## ADR-023 — Idempotency per module; accepted gaps (Accepted)
Context: Checkout placement (`Idempotency-Key` + request hash), payment webhooks (unique provider event ID) and order stock movements (`dedupeKey`) were already idempotent. Two gaps remained: an admin stock adjustment retried or double-submitted was applied twice, and two concurrent "Pay now" requests could open two gateway checkouts for one order.
Decision: Fix each gap inside its own module, with the duplicate check in the same write as the change, not a general middleware. Admin adjustments require an `Idempotency-Key` header, stored as the movement's unique `dedupeKey` (`adjustment:<adminId>:<key>`); a replay returns the original movement (`200`), a different body with the same key is `409 IDEMPOTENCY_KEY_REUSED`. Payment attempts get an `attemptNumber` unique per order, taken from the same read of the order's attempts that allowed a new one (placement always uses 1), and a retry while the latest attempt is still being opened answers `409 PAYMENT_ATTEMPT_IN_PROGRESS`; the client waits and asks again.
Alternatives: A general `Idempotency-Key` middleware with a stored-response collection for every POST (responses cached outside the business transaction can replay stale results, and need TTL and cleanup); an `isOpen` flag on payments with a partial unique index (every status change must remember to clear it, or the order is blocked); a lock field on the order (puts gateway state on the order, against ADR-013).
Consequences: No new collection or backfill; one new index on `payments`. Accepted gaps, left as they are: `POST /cart/items` adds to the existing quantity, so a double click adds twice (visible in the cart and fixable before paying); duplicate address creation is possible (harmless); reviews, voucher codes and product slugs are already protected by unique indexes; outgoing PayMongo create-checkout calls send no idempotency key (the attempt guard already prevents a second call for the same order at once, except after an attempt has been stuck in `created` for over 60 s and is treated as abandoned). An old admin tab without the new header gets a `400` until reloaded after deploy.
Date: 2026-12-10; amended 2026-12-29 (the number was first counted in a separate read, so an attempt created between the two reads could be skipped past and a second checkout opened).

## ADR-024 — Storefront redesign: one font package, no UI library (Accepted)
Context: The owner wanted a more professional, responsive storefront with neon green accents, without changing how pricing, stock, orders, payments or sign-in work.
Decision: Keep the volt/pine brand and Tailwind-only styling. Add one client dependency, `@fontsource-variable/plus-jakarta-sans` (OFL-1.1), because the CSP blocks hosted font services. Animations are CSS. `GET /store` gains a read-only `onlinePaymentEnabled` so the storefront never advertises a payment method that is off.
Alternatives: A component or animation library (more code to download and a second styling system); Google Fonts (needs a CSP exception and sends visitor IPs to a third party); the system font (no download, but a plainer look).
Consequences: Category photos, an admin-editable hero banner, best sellers and quick-add from product cards need schema or API work and are left for later. Deploy the API with the client: until then the field is missing and online payment is not mentioned on the home page, product pages or footer. No migration; reverting the client is enough to roll back.
Date: 2026-12-23

## ADR-025 — One Render service for the store and the API (Accepted)
Context: The store ran as a Render static site plus a Render API. That takes two service slots, needs an `/api` rewrite and security headers kept by hand in the dashboard, and passes every API call through an extra proxy. The owner asked for one service.
Decision: In production Express serves `client/dist` when it has been built: hashed `/assets` cached for a year, other files rechecked, and `index.html` for page addresses. Unknown `/api`, `/uploads` and `/assets` addresses and missing files stay JSON 404s. Pages get the same security headers as `client/vercel.json`; a test compares the two. Without a build the service is API-only, so separate hosting keeps working unchanged.
Alternatives: Keep two services (the page opens while the API sleeps, and client deploys do not restart the API); Vercel for the client (ADR-007, a second provider).
Consequences: One address, no rewrite and no CORS in normal use. On a free instance the whole store, not only its data, waits for the server to wake. Every client deploy restarts the API. No new dependency (Render compresses responses at its edge) and no migration; going back means deploying the client separately again.
Date: 2026-12-29

## ADR-026 — Playwright browser tests on their own in-memory store (Accepted)
Context: Phase 7 left browser tests out; the API journeys and the client tests each cover one side, but nothing checked them together. The local `server/.env` points at the production database (ADR-022), so browser tests must not use the normal dev server.
Decision: Add `@playwright/test` (root dev dependency) with tests in `tests/e2e/`. The suite builds the client and starts its own server: the real Express app serving the build (as in ADR-025) on port 4310, an in-memory MongoDB replica set and the sandbox gateway, with every setting written in code. CI runs it as a separate job without secrets.
Alternatives: Testing against `npm run dev` (would write to the live store); a separate Atlas test database (needs secrets in CI and cleanup between runs); Cypress (a second runner with no gain here).
Consequences: Each developer downloads Chromium once (about 320 MB). Only Chromium is covered. The page security headers and same-origin setup are exercised as in production, but not HTTPS, secure cookies, PayMongo, Cloudinary or email. No production code changed; removing the folder, config, scripts and dependency undoes it.
Date: 2026-12-29

## ADR-027 — Store opens from a saved build, with a "waking up" message (Accepted)
Context: The free Render instance stops after a quiet time and takes up to about a minute to start. Since ADR-025 it also serves the pages, so visitors saw nothing of the store meanwhile.
Decision: (1) `services/serverWakeUp.js` watches the GET requests made while the app opens. After 4 seconds without an answer, or a network failure, 502/503/504 or non-JSON page, one notice above the page says so. Unreachable GETs are retried after 1, 2, 4 and then 8 seconds, 12 times, then on "Try again" or when the connection returns. They stay open meanwhile, so a sleeping server never looks like a signed-out session. Any API error counts as an answer. Changes (POST, PUT, PATCH, DELETE) are never retried. (2) The service worker saves the files of one build and opens pages from them. A Vite plugin (`client/scripts/serviceWorkerPrecache.js`) writes the file list and a version made from the file contents. A new build waits for the visitor to press Reload, because open pages still need their own script files. `/api`, `/uploads`, other sites and other methods are never intercepted; `sw.js` is sent with `no-cache`.
Alternatives: A keep-awake ping (uses up the shared free hours); a separate static site (undoes ADR-025, but would also help first visits); `vite-plugin-pwa` (a dependency for what about 60 lines do); a paid instance (no sleep, still the advice for real sales).
Consequences: Only returning visitors get the page at once; a first visit still shows the host's loading screen. Each browser saves about 0.8 MB, admin pages included, so an old page never asks for script files a deploy removed. Returning visitors run the previous client until they reload, so API changes must stay compatible with it. Once the server has answered, later requests behave as before, so a server that falls asleep under an open tab is not announced. No new dependency or migration. To roll back, publish a `sw.js` that deletes the `store-build-` caches and unregisters itself; merely removing the file leaves returning visitors on the saved copy.
Date: 2026-12-31

## ADR-028 — Backup and restore in the admin, by temporary collections and a swap (Accepted)
Context: The free Atlas tier has no backups, and the store owner needs one they can make and put back without a terminal.
Decision: (1) A backup is one gzipped JSON Lines file (canonical Extended JSON, so types stay exact) read from a single snapshot. It holds 17 collections. Left out: admin accounts, sessions, password reset tokens and photo files. (2) A restore replaces everything. It loads the checked file into temporary collections with their indexes, writes a "ready" mark and then renames them over the real ones. Before the mark, a failure changes nothing; after it, the swap is always finished, if need be by the next server start before it accepts requests. (3) A lock in the database refuses all other changes with `423`, and makes the expiry job wait. (4) Download and restore ask for the admin password again, with a limit on wrong tries. (5) Unpaid online orders in the backup are cancelled and their stock and voucher use returned, because their checkouts are over. Customers are signed out; open pages reload. Orders paid online since the backup are listed for the admin. (6) `npm run backup` also saves the admin accounts; `npm run restore` writes only into an empty database.
Alternatives: One transaction (too much data for one); deleting and inserting in place (a crash leaves half a store); `mongodump` (needs a terminal and tools, and checks nothing; still fine as a second kind of backup); Atlas M10 backups (cost; still the advice for real sales).
Consequences: Changes made after the backup are lost, and photos deleted since then cannot come back. The database needs room for two copies. A very slow download can outlive the snapshot (about 5 minutes) and breaks off. Command-line scripts such as `admin:create` and `db:sync-indexes` do not look at the lock: do not run them during a restore. An older server version does not know the lock, so do not restore in the middle of a deploy. Schema changes must follow the rule in DATABASE_ARCHITECTURE.md. Tested on MongoDB in memory, not yet on Atlas. No new dependency and no migration; to roll back, deploy the previous version. The `maintenance` collection may stay.
Date: 2027-01-01
