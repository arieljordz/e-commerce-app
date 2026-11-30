# Prompt 06 — Release readiness audit

Audit the application for a production release. Do not deploy or change production settings.

Check:
- Auth/session security and admin bootstrap.
- Customer ownership and admin authorization.
- Product variants/SKUs and inventory concurrency.
- Server-side totals and immutable order snapshots.
- COD lifecycle and online payment gateway sandbox/webhook verification.
- Manual shipping fee and fulfillment audit trail.
- Cancellation/refund behavior.
- Input validation, rate limiting, upload security and PII-safe logs.
- Tests, accessibility, performance, backups, monitoring and recovery.
- Vercel/Render/Atlas configuration and secret separation.

Produce a go/no-go report, prioritized blockers, test evidence and a launch checklist. Clearly mark anything not verifiable from the repository.
