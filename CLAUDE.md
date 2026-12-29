# CLAUDE.md — Single-Store MERN E-Commerce

## Project mission
Build a production-minded, single-store general e-commerce application. The first release has one store operator and two primary experiences: customer storefront and protected admin dashboard. Keep module boundaries clean so a future multi-vendor version can be introduced deliberately, but do not implement vendor onboarding, seller portals, seller payouts, commissions, or order splitting in this release.

## Fixed technology decisions
- Frontend: React + Vite + JavaScript (ES modules); no TypeScript.
- Backend: Node.js + Express + JavaScript; no TypeScript.
- Database: MongoDB Atlas + Mongoose.
- Styling: Tailwind CSS.
- Deployment: one Render web service; Express serves the built client and the API (ADR-025). Hosting the client separately (Vercel or a Render static site) stays possible.
- Product image storage: Cloudinary (or a replaceable object-storage adapter).
- API style: versioned REST API under `/api/v1`.
- Authentication: secure server-managed session or short-lived access token with refresh strategy; prefer HttpOnly, Secure, SameSite cookies in production. Never store long-lived credentials in localStorage.
- Payments: Cash on Delivery (COD) plus GCash/Maya through a supported payment gateway. Integrate via a provider adapter; do not pretend to call GCash/Maya directly unless a chosen gateway supports it.
- Shipping: admin-managed fulfillment with manually configured shipping fee. No courier API integration in the initial release.
- Currency: PHP. Store monetary values as integer centavos and include currency code.
- Product catalogue: general online store with optional configurable variants (e.g. size, color, material, capacity). Inventory is tracked at variant/SKU level when variants exist.

## Product scope
### Customer
- Registration, login, logout, password reset and profile.
- Browse homepage, categories, product listing and product details.
- Search, filter, sort and pagination.
- Product variants, availability and stock display.
- Cart, wishlist, address book and checkout.
- Select COD or supported online payment method.
- View order history, order detail and status timeline.
- Submit eligible product reviews.
- Receive in-app order notifications (email/SMS only if configured).

### Admin
- Dashboard summary.
- Manage products, images, categories, variant options/SKUs and stock.
- Manage orders, payment state, manual shipping fee and fulfillment status.
- Manage customers, vouchers/promotions, reviews and store settings.
- View inventory movements and audit logs.
- Configure gateway credentials only through deployment secrets/provider dashboard; never expose secrets in browser code.

### Explicitly out of scope for v1
- Seller registration, seller dashboard, seller-specific permissions.
- Multi-vendor checkout, split orders, seller commission and payout.
- Courier API, live shipping quotes and automated tracking.
- Native mobile applications, subscriptions and complex loyalty points.
- Microservices, event streaming infrastructure or premature abstractions.

## Architecture principles
- Use a modular monolith: one Express API, clear domain modules, explicit service boundaries.
- Treat `store` as the sole merchant context in v1. Keep store-wide settings and product/order services decoupled enough to add a `storeId`/vendor concept later, but do not add nullable vendor fields everywhere without a concrete use.
- Do not design APIs or UI around sellers. Avoid `sellerId`, `vendorId`, commission, payout, and seller role in current implementation.
- Keep payment provider integration behind an interface/adapter. Keep order lifecycle separate from gateway-specific status.
- Keep shipping calculation separate from order fulfillment. Admin sets/adjusts the shipping fee according to documented policy.
- Use database transactions where supported and appropriate; design safe compensating behavior for deployments where transactions are unavailable. MongoDB Atlas replica sets support transactions.
- Enforce stock consistency with conditional atomic updates / transactions. Never rely on client-submitted stock or prices.
- Snapshot product name, SKU, selected variant, unit price, quantity, discounts, shipping fee, totals and shipping address into each order.
- Use integer centavos for all money; never use floating-point arithmetic for currency.
- Validate every request at the API boundary. Use a consistent error response format.
- Enforce authentication, role checks and resource ownership on the server. Hiding a button is not authorization.
- Make payment webhooks signature-verified, idempotent and auditable.
- Never log passwords, tokens, gateway secrets, full payment credentials or sensitive personal data.
- Add indexes based on real query patterns; document each index and avoid redundant indexes.
- Use pagination for all potentially large lists.
- Prefer accessible, responsive, minimalist UI with clear loading, empty, error and success states.

## Working rules for Claude
1. Inspect the existing repository, package manifests, routes, models, tests and Git status before changing anything.
2. If the repository is empty, propose the structure and implement only the approved phase.
3. Do not overwrite or delete user work. Do not run destructive database commands or production migrations without explicit approval.
4. Before editing, summarize the approach and list the files likely to change for non-trivial tasks.
5. Follow existing conventions unless they conflict with this file; explain any necessary migration.
6. Use JavaScript only. Do not introduce TypeScript, `.ts`, `.tsx`, or type-generation tooling.
7. Do not add dependencies without explaining why and checking compatibility.
8. Keep modules small and cohesive. Avoid giant controllers, giant components and duplicated business rules.
9. Add or update tests for behavior changes. Run relevant lint, tests and build; report the exact commands and results. Never claim a test passed unless it was run.
10. For bug fixes, reproduce or explain the failing behavior before changing code.
11. For API changes, update API documentation and frontend callers together.
12. For schema changes, include migration/backfill considerations, indexes and rollback notes.
13. For payment/shipping/inventory changes, describe failure cases and consistency guarantees.
14. Ask a focused question when a required business rule is unknown; otherwise state a conservative assumption and proceed.
15. Never expose `.env`, secrets, private keys, access tokens or customer payment data.

## Definition of done
- Customer and admin authorization enforced server-side.
- Inputs validated and outputs sanitized.
- Price, discount, shipping and stock are calculated on the server.
- Orders preserve immutable purchase snapshots.
- Inventory updates are atomic and have auditable movement records.
- Online payments are verified through gateway webhooks and idempotency controls.
- COD has an explicit collection/confirmation lifecycle.
- Admin fulfillment actions are permission-checked and recorded.
- Tests cover critical flows and failure paths.
- Responsive UI includes accessibility basics.
- Documentation, `docs/ENVIRONMENT_VARIABLES.md` (variable tables and env templates; there are no `.env.example` files), deployment instructions and operational notes are updated.
