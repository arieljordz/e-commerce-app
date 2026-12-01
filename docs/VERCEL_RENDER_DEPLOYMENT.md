# Vercel + Render + MongoDB Atlas deployment

Hosting uses the default domains: `<project>.vercel.app` for the client and `<service>.onrender.com` for the API (ADR-007). The browser only ever talks to the Vercel origin; Vercel forwards `/api/*` to Render. Payment-gateway webhooks call the Render URL directly.

> The steps below are the Phase 0 plan. They have not been run against real Vercel/Render projects yet; verify each one during the first deployment (roadmap Phase 7, or earlier for a staging deploy).

## Frontend — Vercel
- Import the repository and set **Root Directory** to `client`. Vercel detects the npm workspace (lockfile at the repo root).
- Framework preset: Vite. Build command: `npm run build`. Output directory: `dist`.
- Edit `client/vercel.json` and replace `REPLACE-WITH-RENDER-SERVICE` with the Render service host. Vercel rewrites cannot read environment variables, so this URL is committed.
- The same file holds the SPA fallback rewrite to `index.html`. The `/api` rule must stay first.
- Leave `VITE_API_BASE_URL` unset (defaults to `/api/v1`) unless you have a specific reason.
- Configure production and preview environments separately.

## Backend — Render
- Node web service from the repository, **Root Directory** left empty (repo root, so the workspace lockfile is used).
- Build command: `npm ci --workspace server --include-workspace-root=false --omit=dev`
- Start command: `npm start --workspace server`
- Node version comes from `engines` (`>=22.13.0`); pin with `NODE_VERSION` if Render picks something else.
- Environment: `NODE_ENV=production`, `CLIENT_ORIGIN=https://<project>.vercel.app`, `MONGODB_URI`, `TRUST_PROXY`, `ACCESS_TOKEN_SECRET`, `IP_HASH_SECRET` (new random values, not the development ones), `STORAGE_PROVIDER=cloudinary`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CLOUDINARY_FOLDER` (e.g. `store-prod`). Render sets `PORT`. The API refuses to start with local image storage in production because Render's disk is wiped on every deploy.
- `TRUST_PROXY`: requests pass through Vercel and then Render's proxy. Start with `1`; confirm the correct hop count in Phase 1 (rate limiting relies on the client IP) by logging `req.ip` on staging.
- Health check path: `/api/v1/health` (always 200 while the process is serving; body reports `database` state).
- CORS is restricted to `CLIENT_ORIGIN`. Vercel preview deployments have their own URLs; add them to `CLIENT_ORIGIN` only if previews must call the API.
- Free-tier services sleep when idle; the first request after a sleep is slow. Gateways retry webhooks, and webhook handling is idempotent.

### Online payments (PayMongo)
1. In the PayMongo dashboard (test mode first) copy the secret key.
2. Create a webhook pointing at the **Render** URL `https://<service>.onrender.com/api/v1/payments/webhooks/paymongo` with the event `checkout_session.payment.paid`; copy its `whsk_…` secret.
3. In Render set `PAYMENT_PROVIDER=paymongo`, `PAYMONGO_SECRET_KEY`, `PAYMONGO_WEBHOOK_SECRET`, and `APP_URL=https://<project>.vercel.app` (customers return there after paying). Redeploy.
4. In the admin, Store settings → Online payment → turn on GCash and Maya.
5. Place a test order with each wallet and check that it becomes "Order placed · Paid". For live mode, repeat with the live key and a new live webhook (it has its own secret).
- The expiry job runs inside the web process every minute. On a free instance that sleeps, unpaid orders are cancelled when it wakes up; the job asks PayMongo first, so a paid order is never cancelled.
- Never put PayMongo keys in the client or in Vercel.

## MongoDB Atlas
- Dev cluster for local development and tests that need a real database; a separate cluster or at least separate database and user for production.
- Restrict network access. Render's outbound IPs are listed in the service settings; avoid `0.0.0.0/0` where possible.
- Enable backups appropriate to business risk.
- Transactions are supported on all Atlas cluster tiers (replica sets).
- In production, Mongoose `autoIndex` is off. Create indexes deliberately on each deploy that adds models or indexes: run `npm run db:sync-indexes -w server -- --dry-run` against production (from a machine with the production `MONGODB_URI`), review, then run it without `--dry-run`. It only creates indexes; `--drop-extra` is needed to drop undeclared ones.
- First admin: run `npm run admin:create -w server -- --email … --name …` once against production.

## Launch checks
- HTTPS everywhere.
- Correct CORS and cookie flags.
- Secrets are not in Git or client bundle.
- Payment gateway sandbox verified before production credentials.
- Webhook endpoint is public but signature-verified and rate-limited appropriately.
- Backups and restore procedure tested.
- Logging/monitoring and error reporting configured.
- Rollback procedure documented.
