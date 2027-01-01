# Release readiness (Phase 7)

Audit date: 2026-12-01, commit after `50f1437` (Phase 6). Method: prompt 06 checklist against the repository, the automated test suites and the Phase 7 changes. Nothing was deployed and no production setting was changed.

## Verdict
- **Staging: GO.** The code is ready to deploy to a staging Vercel + Render + Atlas setup with PayMongo **test** keys.
- **Production: NO-GO until the owner blockers below are closed.** None of them is a known code defect; each needs an account, a secret, a decision or a check on the real hosting, which cannot be verified from the repository.

## Blockers (owner / deployment — not verifiable from the repository)
| # | Blocker | How to close |
|---|---|---|
| B1 | In progress: the code can run as one Render service (ADR-025, 2026-12-29); creating that service and the end-to-end smoke test are not done yet | Follow [VERCEL_RENDER_DEPLOYMENT.md](VERCEL_RENDER_DEPLOYMENT.md) for staging, then production |
| B2 | `TRUST_PROXY` hop count unconfirmed (rate limits and IP hashes depend on the real client IP) | Follow the [`TRUST_PROXY` check](VERCEL_RENDER_DEPLOYMENT.md#trust_proxy) on the deployed service |
| B3 | Production secrets | Prepared in `server/.env.production` and set in Render: a production-only `ACCESS_TOKEN_SECRET`; `IP_HASH_SECRET`, the Atlas user and the Cloudinary keys are shared with local development (ADR-022); SMTP and PayMongo live keys when ready. The production Atlas password also lives in `server/.env` on developer machines: if it was ever pasted anywhere else, rotate it |
| B4 | Backups: Atlas free (M0) clusters have **no** backups | Production on M10+ with Cloud Backup, or a scheduled `mongodump` (see deployment doc), or regular downloads in Admin → Backup (ADR-028). Perform one restore test before launch |
| B5 | Production email | Create the SMTP account, verify the sender, set `EMAIL_PROVIDER=smtp` and the `SMTP_*` variables; check the startup log says "Email provider ready"; send a password reset to yourself |
| B6 | PayMongo merchant onboarding and live mode | Live keys + live webhook, then one real GCash and one Maya order (refund them in the dashboard and record the refunds) |
| B7 | Policies are drafts written from BUSINESS_RULES | Owner (ideally with legal advice) reviews Privacy, Terms, Shipping and Returns pages; set contact email/phone in Admin → Store settings; check Data Privacy Act registration duties with the NPC |
| B8 | Monitoring not set up | Uptime monitor on `/api/v1/health/ready`, Render notifications for failed deploys/crashes |
| B9 | Render plan | Free instances sleep: payment expiry runs late and first requests are slow. Use a paid instance for production; keep **one** instance (in-memory rate limits) |

## Checklist results (prompt 06)
| Area | Result | Evidence |
|---|---|---|
| Auth/session security, admin bootstrap | ✅ | HttpOnly/SameSite cookies, Secure in production (`auth.test.js`); rotating refresh tokens with reuse detection; rate-limited login/register/reset; reset token in URL fragment, single use, signs out all sessions (`journeys.test.js`); first admin only via `admin:create` |
| Customer ownership, admin authorization | ✅ | Role read from the database per request; deactivation takes effect immediately; cross-customer order/address/notification/review access → 404/403; customer → admin 403 (`journeys.test.js` "access control", `adminOps.test.js`) |
| Variants/SKUs, inventory concurrency | ✅ | Conditional decrements in transactions, race tests for last unit (`checkout.test.js`), ledger matches stock (`journeys.test.js`), restock exactly once on cancel/return/expiry |
| Server-side totals, immutable snapshots | ✅ | Client never sends prices; `expectedTotalCentavos` check; voucher, shipping, totals computed and snapshotted (`checkout.test.js`, `vouchers.test.js`, journeys) |
| COD lifecycle, online payments | ✅ | Cash collected must equal the total; failed collection; signed + deduplicated webhooks, forged webhook 401, browser return not trusted (`payments.test.js`, journeys) |
| Shipping fee and fulfilment audit trail | ✅ | Per-order fee only on unpaid COD before shipping, every admin change audited (`adminOrders.test.js`) |
| Cancellation/refunds | ✅ | Guarded transitions; paid → `refund_pending` → recorded refund; vouchers given back once |
| Validation, rate limiting, uploads, PII-safe logs | ✅ (fixed in Phase 7) | zod on every route; **new** limits on checkout (voucher guessing), order placement, reviews, webhooks and an API-wide ceiling (`rateLimits.test.js`); image type checked from bytes; logs redact cookies/tokens/passwords, email driver never logs bodies (`email.test.js`) |
| Tests | ✅ | See "Test evidence" |
| Accessibility | ⚠️ partly | Skip link, labelled controls, focusable main, status roles, per-page document titles (**new**). No automated axe/Lighthouse run and no screen-reader pass yet — do one manual pass on checkout and admin order detail |
| Performance | ✅ basic | Admin pages lazy-loaded (**new**): storefront bundle 518 kB → 450 kB (134 kB gzip); hashed assets cached for a year; catalogue responses cached 60 s; paginated lists with documented indexes. No load test |
| Backups, monitoring, recovery | ❌ owner | B4, B8; procedures documented in the deployment doc |
| Vercel/Render/Atlas config, secret separation | ⚠️ | Secrets only in Render; client has only `VITE_` public values; env validated at startup (production now requires `https://` origins and refuses sandbox payments/local storage); security headers + CSP for the SPA (**new**). Real configuration is B1–B3 |

## Phase 7 changes
- SMTP email (nodemailer) with startup connection check; order status emails when a real provider is configured (`EMAIL_ORDER_UPDATES`).
- Rate limits for checkout, order placement, reviews, webhooks and all API calls.
- `GET /health/ready` for uptime monitors; public `GET /store` for policy pages and the footer.
- Production config refuses non-HTTPS `CLIENT_ORIGIN`.
- Vercel security headers (CSP, frame-ancestors, nosniff, HSTS, Referrer/Permissions-Policy) and long-lived asset caching.
- Policy pages (Privacy, Terms, Shipping, Returns) linked from the footer; document titles on every page.
- API journey tests for the six critical journeys plus password reset.

## Test evidence
Commands run on 2026-12-01 (Windows, Node 22):
- `npm run lint` — no problems
- `npm run format:check` — all files formatted
- `npm test -w server` — 23 files, 176 tests passed (journeys, concurrency, payments, rate limits, email included)
- `npm test -w client` — 14 files, 88 tests passed
- `npm run build -w client` — built; main bundle 453 kB (135 kB gzip), admin pages in separate chunks

CI (`.github/workflows/ci.yml`) runs the same commands on every push.

## Known limitations (accepted for v1)
- Rate limits are per process (in memory): run a single API instance, or move to a shared store before scaling out.
- No error-tracking service; errors go to Render logs with a request ID (users see it in error messages).
- Browser tests (added 2026-12-29, ADR-026) run in Chromium only, not Safari or Firefox.
- Email is sent without a queue: a failed order email is logged, not retried.

## Launch checklist
1. Close B1–B9.
2. Staging: deploy, run through the [smoke test](VERCEL_RENDER_DEPLOYMENT.md#smoke-test) with PayMongo test keys.
3. Production: `db:sync-indexes --dry-run` → review → run; `admin:create`; set Store settings (name, contact, shipping fee, COD limit).
4. Switch PayMongo to live keys and webhook; place and refund one real order per wallet.
5. Remove the login page's test accounts: empty `DEMO_ACCOUNTS` in `client/src/config/demoAccounts.js`, and disable the accounts in the database or change their passwords. Hiding the panel is not enough.
6. Announce. Watch Render logs and the uptime monitor for the first days.
7. If something goes wrong, follow [Rollback](VERCEL_RENDER_DEPLOYMENT.md#rollback).
