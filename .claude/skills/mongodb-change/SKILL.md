---
name: mongodb-change
description: Plans and implements safe MongoDB/Mongoose schema, index and data changes.
---
# MongoDB change workflow
- Inspect current schemas, query patterns, indexes and existing data assumptions.
- State whether a field is required, optional, embedded or referenced and why.
- Use integer centavos for monetary values.
- Add indexes only for identified query/uniqueness needs.
- For stock, use conditional atomic updates and transactions when multiple documents must change together.
- Preserve order snapshots; do not populate historical orders from mutable product data.
- Provide migration/backfill, validation, rollback and deployment-order notes.
- Never drop collections or run destructive production changes without explicit approval.
- Test with representative data and explain Atlas transaction requirements.
