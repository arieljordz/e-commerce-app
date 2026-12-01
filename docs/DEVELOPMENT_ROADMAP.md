# Development roadmap

Build in vertical slices. Do not generate the whole app in one prompt.

## Phase 0 — Discovery and foundation
Confirm guest checkout, shipping fee policy, gateway/provider, COD serviceability, cancellation/refund policy and admin bootstrap. Create repo, lint/format, environment validation, health endpoint, DB connection and CI baseline.

Status (2026-12-01): foundation implemented. Decided: Atlas dev cluster (ADR-008), default vercel.app/onrender.com domains with same-origin rewrite (ADR-007), account required for checkout (ADR-009), v1 business rules (ADR-011, `docs/BUSINESS_RULES.md`). Still open: payment gateway (Phase 5), production email provider (Phase 7).

## Phase 1 — Authentication and layouts
Customer registration/login/logout/reset, secure cookie strategy, admin seed/bootstrap procedure, authorization middleware, storefront/admin layouts and route guards.

Status (2026-12-01): implemented on branch `feat/phase-1-auth` — auth endpoints, `/me` profile and password change, rotating refresh sessions, rate limits, origin check, audit log, console email driver, `admin:create` and `db:sync-indexes` scripts, sign-in/register/reset/account pages and route guards. Admin customer management stays in Phase 6.

## Phase 2 — Catalogue and admin product management
Categories, products, images, configurable variants, SKU uniqueness, variant stock, product listing/detail and admin CRUD.

Status (2026-12-01): implemented on branch `feat/phase-2-catalog` — two-level categories; products with optimistic versioning; options (add-only once variants exist); variant matrix with opening-stock `initial` movements in one transaction; image uploads through a storage adapter (local disk in development, Cloudinary in production — ADR-015); public listing with search, category and price filters, sorting and pagination; product detail with variant selection; admin categories page and product editor. Restocks/adjustments and add-to-cart come in Phase 3.

## Phase 3 — Cart and inventory
Persistent cart, server-side price refresh, stock validation, inventory movement records, atomic adjustment and concurrency tests.

Status (2026-12-01): implemented on branch `feat/phase-3-cart` — customer cart re-priced on every read with one-time warnings (price changed, quantity reduced, out of stock, unavailable) and quantities capped at stock and 99; wishlist of active products; admin restock/correction with a required reason, applied atomically with a movement record and audit entry (concurrency-tested: stock never goes below zero and the ledger always matches stock); admin inventory page with low-stock list and filterable stock history; "Adjust" on each variant in the product editor. Stock is checked in the cart but only reserved when an order is placed (Phase 4).

## Phase 4 — Checkout and orders
Address book, checkout preview, shipping fee policy, voucher rules if needed, order snapshots, idempotent order creation and COD.

Status (2026-12-01): implemented on branch `feat/phase-4-checkout` — address book (up to 10, one default); admin store settings (flat shipping fee, optional free-shipping threshold, COD on/off and maximum, audited, optimistic versioning); checkout preview with problems; COD order placement in one transaction with idempotency keys, a confirmed-total check, race-safe stock decrement and order snapshots; order confirmation email; customer order history, detail with timeline, and cancellation before processing (restocks once). Moved to Phase 6: vouchers (no admin screen to create them before then) and in-app notifications (mostly produced by admin status changes). Admin order management and the COD collection step remain Phase 6; online payment and the unpaid-order expiry job remain Phase 5.

## Phase 5 — Online payments
Choose gateway after verifying Philippine merchant availability and GCash/Maya support. Implement provider adapter, sandbox checkout, signed webhooks, idempotency, reconciliation and failure tests.

Status (2026-12-01): implemented — PayMongo Checkout Sessions adapter (ADR-018) and a development sandbox provider; GCash/Maya choice at checkout; `pending_payment` orders with a configurable hold; signed, deduplicated webhooks with amount checks; retry ("Pay now"); customer cancel closes the checkout; expiry job with gateway reconciliation and exactly-once restock; late payments become `refund_pending`; admin toggle for online payment. Still open: PayMongo merchant onboarding and live keys (owner), admin alerts and refund recording (Phase 6).

## Phase 6 — Admin operations
Order queue, manual shipping fee management, packing/shipping/delivery updates, cancellation handling, customer lookup, audit logs and reports.

Status (2026-12-01): implemented — admin order queue and detail with guarded fulfilment transitions, COD cash collection on delivery, failed delivery and returns (restock once), admin cancellation, per-order shipping fee changes, manual refund recording and internal notes; vouchers (admin screens, checkout, race-free limits, given back on cancel); reviews after delivery with moderation and rating sync; in-app notifications for customers and admin alerts (late payments, amount mismatches); admin customers (lookup, deactivate), admin accounts, audit log page; dashboard. Still open: email/SMS for notifications (only if configured, Phase 7), reports beyond the dashboard.

## Phase 7 — Quality and launch
E2E critical paths, security review, accessibility, performance, backups, monitoring, production secrets, Vercel/Render/Atlas deployment and rollback checklist.

Status (2026-12-01): implemented in the repository — release-readiness audit with go/no-go ([RELEASE_READINESS.md](RELEASE_READINESS.md)); SMTP email driver and order status emails (ADR-020); rate limits for checkout, orders, reviews, webhooks and the whole API; readiness endpoint and public store details; HTTPS-only origins in production; Vercel security headers and asset caching; lazy-loaded admin; policy pages; per-page titles; API journey tests; deployment, monitoring, backup and rollback procedures. Still open (owner): blockers B1–B9 in the readiness report — hosting, secrets, backups, SMTP account, PayMongo live mode, policy review, monitoring.

## Release gate
No production launch until payment webhook verification, inventory consistency, admin authorization, customer order ownership, privacy policy, terms, refund/cancellation and shipping policies are tested and documented.
