# Prompt 00 — Repository audit and plan

Read `CLAUDE.md` and all relevant docs first. Inspect this repository, its Git status, package manifests, current code, routes, models and tests. Do not modify files yet.

My goal is a single-store general e-commerce application using React + Vite + JavaScript, Node + Express + JavaScript, MongoDB Atlas, Tailwind CSS, Vercel and Render. It supports COD plus GCash/Maya through a selected payment gateway, manual shipping fee/admin fulfillment, and product variants with SKU-level stock. Keep modular boundaries suitable for possible future multi-vendor expansion, but do not build seller features now.

Deliver:
1. Current repository state and existing conventions.
2. Gaps against the architecture docs.
3. Risks or conflicting decisions.
4. Recommended phase-by-phase plan with exact files likely to change.
5. Questions that block implementation only.

Do not install dependencies, rewrite files, create/delete collections or make database changes during this audit.
