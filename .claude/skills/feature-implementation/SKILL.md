---
name: feature-implementation
description: Implements a scoped feature safely across the React client and Express API.
---
# Feature implementation workflow
1. Read CLAUDE.md and relevant architecture/API docs.
2. Inspect existing code and Git status.
3. Clarify acceptance criteria, roles, data ownership and failure cases.
4. Identify impacted client, API, database, tests and docs.
5. Propose a short plan before non-trivial edits.
6. Implement the smallest cohesive vertical slice.
7. Validate on the server; never trust client totals or permissions.
8. Add tests and update docs/API contract.
9. Run relevant lint, tests and build; report exact output.
10. Summarize changed files, behavior, assumptions and follow-ups.

For checkout, inventory, payment or order work, explicitly reason about concurrency, retries, duplicate requests and rollback/compensation.
