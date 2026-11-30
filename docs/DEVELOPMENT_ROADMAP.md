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

## Phase 5 — Online payments
Choose gateway after verifying Philippine merchant availability and GCash/Maya support. Implement provider adapter, sandbox checkout, signed webhooks, idempotency, reconciliation and failure tests.

## Phase 6 — Admin operations
Order queue, manual shipping fee management, packing/shipping/delivery updates, cancellation handling, customer lookup, audit logs and reports.

## Phase 7 — Quality and launch
E2E critical paths, security review, accessibility, performance, backups, monitoring, production secrets, Vercel/Render/Atlas deployment and rollback checklist.

## Release gate
No production launch until payment webhook verification, inventory consistency, admin authorization, customer order ownership, privacy policy, terms, refund/cancellation and shipping policies are tested and documented.
