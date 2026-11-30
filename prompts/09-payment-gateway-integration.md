# Prompt 09 — Integrate the selected payment gateway

Selected provider: [PROVIDER]
Official documentation URL/reference: [DOCUMENTATION]
Supported methods confirmed: [GCASH / MAYA / OTHER]
Environment: SANDBOX FIRST

Inspect the provider's official current documentation and our existing payment module. Do not assume direct GCash/Maya API access. Implement a provider adapter behind a stable internal interface.

Requirements:
- Create payment attempt server-side from an existing validated order.
- Verify provider support for chosen methods and merchant account prerequisites.
- Never accept amount, currency or payment success from the browser as authoritative.
- Verify webhook signature using the exact provider-required raw body/headers.
- Deduplicate event IDs and make state transitions idempotent.
- Validate reference, amount and currency against our payment record.
- Handle duplicate, delayed, failed and out-of-order events.
- Store only necessary non-sensitive metadata.
- Add sandbox tests and reconciliation notes.
- Document secrets as environment variables; never commit credentials.

Before coding, summarize provider-specific requirements and any gaps in documentation. Do not enable production credentials or deploy.
