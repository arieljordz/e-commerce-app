# API contract (initial proposal)

Base path: `/api/v1`. Use JSON except provider webhook routes. Return a consistent envelope:
- Success: `{ "data": ..., "meta": ... }`
- Error: `{ "error": { "code": "...", "message": "...", "details": ..., "requestId": "..." } }` — `details` only when useful (e.g. validation issues `[{ path, message }]`); `requestId` matches the `X-Request-Id` response header. Unexpected errors return `500 INTERNAL_ERROR` with a generic message.

## Operations
- `GET /health` — liveness for Render. `200 { data: { status: "ok", database, uptimeSeconds } }`. Implemented (Phase 0).

## Public
- `GET /products` — search/filter/sort/paginate active products.
- `GET /products/:slug`
- `GET /categories`
- `POST /auth/register`
- `POST /auth/login`
- `POST /auth/logout`
- `POST /auth/forgot-password`
- `POST /auth/reset-password`

## Customer authenticated
- `GET/PATCH /me`
- `GET/POST/PATCH/DELETE /me/addresses`
- `GET/PUT /cart`
- `POST /cart/items`
- `PATCH /cart/items/:variantId`
- `DELETE /cart/items/:variantId`
- `GET/PUT /wishlist`
- `POST /checkout/preview`
- `POST /orders`
- `GET /orders`
- `GET /orders/:orderNumber`
- `POST /orders/:orderNumber/cancel` (only if policy permits)
- `POST /products/:productId/reviews`

## Admin
- `GET /admin/dashboard`
- CRUD `/admin/products`, `/admin/categories`, `/admin/products/:id/variants`
- `GET /admin/orders`
- `GET /admin/orders/:id`
- `PATCH /admin/orders/:id/status`
- `PATCH /admin/orders/:id/shipping`
- `POST /admin/orders/:id/fulfillment-events`
- `POST /admin/inventory/adjustments`
- CRUD `/admin/vouchers`
- `GET /admin/customers`
- `GET /admin/audit-logs`
- `GET/PATCH /admin/store-settings`

## Integrations
- `POST /payments/webhooks/:provider` — raw body handling and provider signature verification.
- `POST /payments/attempts` — internal authenticated checkout flow only; do not expose arbitrary payment amount creation.

All routes require concrete schemas, rate limits where appropriate, authorization and tests before implementation. This is an initial contract, not a promise that every endpoint is needed in the first sprint.
