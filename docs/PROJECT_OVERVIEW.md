# Project overview

## Product
A general-purpose, single-store online shop for the Philippine market. The customer can discover products, choose variants, add items to cart, check out using COD or a supported GCash/Maya-capable gateway, and track order progress. The admin manages the catalogue, inventory, orders, manual shipping fees and fulfillment.

## Audiences and roles
- `customer`: browses, manages own cart/profile/addresses/orders and eligible reviews.
- `admin`: manages store operations through protected admin routes.
- Guest: may browse only. **Confirmed:** an account is required for cart, wishlist and checkout (ADR-009).

Keep role count intentionally small. Do not implement seller accounts in v1.

## Business rules
Decided rules, store-configurable values and remaining open questions are in [BUSINESS_RULES.md](BUSINESS_RULES.md) (ADR-011). Summary:
- Account required for checkout (ADR-009).
- One flat shipping fee nationwide; optional free-shipping threshold (off by default).
- COD everywhere shipped, up to ₱5,000 by default.
- Customers cancel until `processing`; online refunds handled manually in the gateway dashboard.
- Unpaid online orders auto-cancel after 30 minutes.
- VAT-inclusive prices; receipts issued outside the app.
- One admin to start; email via a console driver until a provider is chosen at deployment.
- Still open: payment gateway (Phase 5).

## Non-goals
Marketplace seller features, automated courier integrations, seller settlements, complex promotions engine and microservices.
