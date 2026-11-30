# Project overview

## Product
A general-purpose, single-store online shop for the Philippine market. The customer can discover products, choose variants, add items to cart, check out using COD or a supported GCash/Maya-capable gateway, and track order progress. The admin manages the catalogue, inventory, orders, manual shipping fees and fulfillment.

## Audiences and roles
- `customer`: browses, manages own cart/profile/addresses/orders and eligible reviews.
- `admin`: manages store operations through protected admin routes.
- Guest: may browse only. **Confirmed:** an account is required for cart, wishlist and checkout (ADR-009).

Keep role count intentionally small. Do not implement seller accounts in v1.

## Business assumptions to confirm before launch
- Gateway/provider and merchant eligibility for GCash/Maya.
- ~~Whether guest checkout is allowed.~~ Decided: account required (ADR-009).
- Shipping fee policy: flat fee, per-area table, or admin-entered per order.
- COD serviceable areas and order-value limits.
- Cancellation cutoff and refund handling.
- Tax/invoice requirements and privacy/consumer rules applicable to the business.

## Non-goals
Marketplace seller features, automated courier integrations, seller settlements, complex promotions engine and microservices.
