# Vercel + Render + MongoDB Atlas deployment

Hosting uses the default domains: `<project>.vercel.app` for the client and `<service>.onrender.com` for the API (ADR-007). The browser only ever talks to the Vercel origin; Vercel forwards `/api/*` to Render. Payment-gateway webhooks call the Render URL directly.

> Updated in Phase 7. The steps have not been run against real Vercel/Render projects yet; verify each one during the first (staging) deployment and tick off the blockers in [RELEASE_READINESS.md](RELEASE_READINESS.md).

## Frontend — Vercel
- Import the repository and set **Root Directory** to `client`. Vercel detects the npm workspace (lockfile at the repo root).
- Framework preset: Vite. Build command: `npm run build`. Output directory: `dist`.
- Edit `client/vercel.json` and replace `REPLACE-WITH-RENDER-SERVICE` with the Render service host. Vercel rewrites cannot read environment variables, so this URL is committed.
- The same file holds the SPA fallback rewrite to `index.html`. The `/api` rule must stay first.
- Leave `VITE_API_BASE_URL` unset (defaults to `/api/v1`) unless you have a specific reason. Set `VITE_APP_NAME` here (Vercel → Settings → Environment Variables) to change the store name: Vercel builds from Git and never reads the git-ignored `client/.env.production`.
- `client/vercel.json` also sets security headers for the SPA: a Content-Security-Policy (scripts and styles only from the site itself, images also from `res.cloudinary.com`, no framing), `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` and HSTS, and caches hashed `/assets/*` for a year. If you serve images from another host or add analytics, extend the CSP first. Check with the browser console on staging: CSP violations are reported there.
- Configure production and preview environments separately.

## Frontend — Render static site (alternative to Vercel)
The client can also be hosted as a Render static site (`<site>.onrender.com`). Render does **not** read `client/vercel.json`, so its API rewrite, SPA fallback and security headers must be set in the Render dashboard instead. If they are missing, every `/api/*` call from the storefront returns 404 and the pages show "Something went wrong" with no products, categories or images.
- New → Static Site from the repository, **Root Directory** left empty (repo root, so the workspace lockfile is used).
- Build command: `npm ci && npm run build --workspace client`. Publish directory: `client/dist`.
- Environment: set `VITE_APP_NAME` here if needed. Leave `VITE_API_BASE_URL` unset (`/api/v1`).
- **Redirects/Rewrites** (in this order; the `/api` rule must be first). Rewrites apply without a redeploy.

  | Source | Destination | Action |
  |---|---|---|
  | `/api/*` | `https://<service>.onrender.com/api/*` | Rewrite |
  | `/*` | `/index.html` | Rewrite |

  The first rule proxies API calls through the site's own origin, so auth cookies stay first-party (ADR-007). The second lets deep links such as `/products/<slug>` load on refresh.
- **Headers**: add the headers from `client/vercel.json` for path `/*` (`Content-Security-Policy`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security`), and `Cache-Control: public, max-age=31536000, immutable` for `/assets/*`. Copy the values from that file so both hosts stay in step.
- API settings: `CLIENT_ORIGIN` and `APP_URL` must be the static site's origin (`https://<site>.onrender.com`). Check the `TRUST_PROXY` hop count on this setup the same way as for Vercel.
- Check: `https://<site>.onrender.com/api/v1/health` returns JSON from the API (not 404), and the home page lists products.

## Backend — Render
- Node web service from the repository, **Root Directory** left empty (repo root, so the workspace lockfile is used).
- Build command: `npm ci --workspace server --include-workspace-root=false --omit=dev`
- Start command: `npm start --workspace server`
- Node version comes from `engines` (`>=22.13.0`); pin with `NODE_VERSION` if Render picks something else.
- Environment: paste `server/.env.production` (Render → Environment → "Add from .env"); it holds `NODE_ENV=production`, `CLIENT_ORIGIN=https://<project>.vercel.app`, `APP_URL`, `MONGODB_URI`, `TRUST_PROXY`, `ACCESS_TOKEN_SECRET` (different from the local one), `IP_HASH_SECRET` (the same as local, because both share the production database, ADR-022), `STORAGE_PROVIDER=cloudinary`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CLOUDINARY_FOLDER` (the same folder as local). Render sets `PORT`. See [ENVIRONMENT_VARIABLES.md](ENVIRONMENT_VARIABLES.md) for the file layout. The API refuses to start with local image storage in production because Render's disk is wiped on every deploy.
- `TRUST_PROXY`: requests pass through Vercel and then Render's proxy. Start with `1`; on staging confirm the hop count (rate limiting and IP hashes rely on the client IP): temporarily set `LOG_LEVEL=debug`, sign in from a known IP and compare. Increase by one if `req.ip` shows a Vercel or Render address.
- `CLIENT_ORIGIN` must use `https://` in production (the API refuses to start otherwise).
- Health checks: Render's health check path `/api/v1/health` (liveness, always 200). Uptime monitors use `/api/v1/health/ready` (503 while the database is unreachable).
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

### Email (SMTP)
Any SMTP service works (ADR-020). Examples: Brevo (smtp-relay.brevo.com:587, login and SMTP key from the Brevo dashboard; verify the sender address first) or a Google Workspace/Gmail account with an app password (smtp.gmail.com:465, `SMTP_SECURE=true`; daily sending limits apply).
1. In Render set `EMAIL_PROVIDER=smtp`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` and `EMAIL_FROM` (e.g. `My Online Store <orders@example.com>` — an address the SMTP account may send from).
2. Redeploy and check the log line "Email provider ready". "SMTP check failed" shows only the SMTP error code; fix credentials/port and redeploy. The API keeps running either way.
3. Send yourself a password reset and place a test order to check delivery and the spam folder. With your own domain, add the provider's SPF/DKIM records.
4. Order status emails (shipped, delivered, cancelled, …) are on by default with SMTP; set `EMAIL_ORDER_UPDATES=false` to keep them in-app only.

## MongoDB Atlas
- Dev cluster for local development and tests that need a real database; a separate cluster or at least separate database and user for production.
- Restrict network access. Render's outbound IPs are listed in the service settings; avoid `0.0.0.0/0` where possible.
- Backups: free M0 clusters have **no** backups. For production use M10+ with Cloud Backup (daily snapshots, point-in-time restore optional), or schedule `mongodump --uri "$MONGODB_URI" --gzip --archive=store-$(date +%F).gz` from a trusted machine and keep copies off Atlas. Test a restore into a scratch cluster with `mongorestore --gzip --archive=… --nsFrom='store.*' --nsTo='restoretest.*'` before launch and after major changes. Product images live in Cloudinary and are not part of database backups.
- Transactions are supported on all Atlas cluster tiers (replica sets).
- In production, Mongoose `autoIndex` is off. Create indexes deliberately on each deploy that adds models or indexes: run `npm run db:sync-indexes -w server -- --dry-run` against production (from a machine with the production `MONGODB_URI`), review, then run it without `--dry-run`. It only creates indexes; `--drop-extra` is needed to drop undeclared ones.
- First admin: run `npm run admin:create -w server -- --email … --name …` once against production.

## Monitoring
- Uptime: an external monitor (e.g. UptimeRobot, Better Stack) on `https://<project>.vercel.app/api/v1/health/ready` every 5 minutes, alerting by email. This checks Vercel, the rewrite, Render and Atlas together.
- Render: enable notifications for failed deploys and service crashes. Logs are JSON (pino) with `req.id`; customers see the same ID in error messages, so search logs by it.
- Watch for: `Payment expiry job failed`, `Order confirmation email failed`, `SMTP check failed`, webhook `401`s (wrong secret), and `RATE_LIMITED` bursts.
- Atlas: enable alerts for connections, disk and replication lag on the production project.

## Smoke test
After every production deploy (staging first):
1. Home and product pages load; browser console shows no CSP errors.
2. Sign in as a customer, add to cart, preview checkout with a voucher, place a COD order; the confirmation email arrives.
3. As admin, move the order to processing → packed → shipped; the customer sees the tracking reference and a notification (and an email with SMTP).
4. With PayMongo test keys (staging) place a GCash order and complete it; the order becomes paid within a minute.
5. `/api/v1/health/ready` returns 200.

## Rollback
- **Client**: Vercel → Deployments → previous deployment → "Promote to Production" (instant). On a Render static site: Events → previous deploy → "Rollback".
- **API**: Render → Events/Deploys → previous deploy → "Rollback". Code and environment changes are independent: revert an environment change by editing the variable back and redeploying.
- **Database**: changes so far only add collections, fields and indexes, so older code keeps working with newer data; rolling back code needs no data migration. Do not drop collections during an incident. Restore from backup only for data loss, into a new cluster first, then switch `MONGODB_URI`.
- **Payments**: set `PAYMENT_PROVIDER=none` (or turn online payment off in Store settings) to stop new online orders; open ones still expire and restock.
- **Email**: set `EMAIL_PROVIDER=console` to stop sending (password reset then stops working; announce it).
- After any rollback, run the smoke test and note the incident in the audit/ops log.

## Launch checks
See the go/no-go report and launch checklist in [RELEASE_READINESS.md](RELEASE_READINESS.md).
- HTTPS everywhere; `CLIENT_ORIGIN` uses https (enforced).
- Correct CORS and cookie flags (Secure, HttpOnly, SameSite=Lax — enforced in production).
- Secrets are not in Git or client bundle.
- Payment gateway sandbox verified before production credentials.
- Webhook endpoint is public but signature-verified and rate-limited (300/min per IP).
- Backups and restore procedure tested.
- Monitoring configured (above).
- Rollback procedure rehearsed once on staging.
