# Prompt 02 — Architecture and database design

Using CLAUDE.md and docs, propose the detailed modular-monolith architecture and MongoDB/Mongoose schema for the approved single-store v1.

Include:
- Domain/module responsibilities and dependency direction.
- Collections, field types, validation, references/embedding, indexes and uniqueness.
- Product + variant/SKU model and stock invariants.
- Order and address snapshots.
- Cart and voucher behavior.
- Payment attempt and webhook idempotency model.
- Inventory movements and transaction boundaries.
- Role/ownership enforcement.
- API contracts and state transition diagrams.

Keep future multi-vendor expansion as a documented seam only. Do not add seller portals, vendor IDs everywhere, split orders, commissions or payouts. Identify unresolved business decisions before finalizing schema. Do not code until I approve the design.
