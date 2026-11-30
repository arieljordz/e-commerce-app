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
