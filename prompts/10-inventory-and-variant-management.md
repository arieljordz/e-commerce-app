# Prompt 10 — Product variants and inventory

Implement product variant/SKU management for a single-store catalogue.

Requirements:
- Support configurable option names and values (e.g. size, color, capacity).
- Each sellable combination has a unique SKU, price (if applicable), active flag and stock quantity.
- Simple products use one default variant so cart/checkout inventory logic stays consistent.
- Prevent duplicate option combinations and duplicate SKUs.
- Validate unavailable combinations and stock on server.
- Use conditional atomic stock changes; use MongoDB transactions for order + movement consistency where supported.
- Record append-only inventory movements for purchases, restocks, returns and admin adjustments.
- Require reason and audit actor for admin stock adjustments.
- Add tests for insufficient stock and concurrent checkout attempts.

Do not implement vendor stock or warehouse complexity in v1.
