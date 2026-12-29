# Environment variables

Never commit env files: `.gitignore` covers `.env` and `.env.*`. The repository has no `.env.example` templates; this page is the reference, and the [templates](#templates) below are the starting point for a new machine.

## Env files
Local development and production share **one database**: the production Atlas database (ADR-022).

| File | Read by | Purpose |
|---|---|---|
| `server/.env` | `npm run dev`, `admin:create`, `db:sync-indexes`, `db:seed-sample` (`node --env-file-if-exists=.env`) | Local API. Connects to the production database. |
| `server/.env.production` | Nothing: a reference copy | The values set in Render → Environment ("Add from .env" accepts the file). |
| `client/.env` | `npm run dev` (Vite) | Local storefront. Optional: the code defaults are the same values. Per-machine overrides go in `client/.env.local`. |
| `client/.env.production` | `vite build` on your own machine only | Hosts build from Git and never see it; set client values in the Render service that builds the client (or in Vercel). |

Every file is laid out in the same section order, each variable with a comment: server — 1 Runtime, 2 URLs and network, 3 Database, 4 Security secrets, 5 Product image storage, 6 Online payments, 7 Email; client — 1 API, 2 Branding. Keep that order when adding variables, so local and production files can be compared line by line.

### Rules that follow from the shared database
- Anything created, edited or deleted while running locally changes the live store.
- `STORAGE_PROVIDER=cloudinary` in both environments, with the same `CLOUDINARY_FOLDER`. Local storage would save `/uploads/...` URLs that exist only on one laptop, and the live site would show broken images.
- `ACCESS_TOKEN_SECRET` **differs** between local and production, so a token signed on a laptop is not accepted by the live API.
- `IP_HASH_SECRET` is the **same** in both, because both write IP hashes into the one database.
- Never use `PAYMENT_PROVIDER=sandbox`: it would create fake paid orders in live data.
- Never run `npm run db:seed-sample` with `server/.env`: it only refuses when `NODE_ENV=production`, so locally it would write sample data into the live store.
- Running the API locally (`NODE_ENV=development`) builds missing indexes in the production database on startup (`autoIndex`).
- Atlas → Network Access must allow both your own IP and Render's outbound IPs.

## Client (Vite; public values only)
| Variable | Default | Notes |
|---|---|---|
| `VITE_API_BASE_URL` | `/api/v1` | Keep it **relative**. Vite proxies `/api` to `localhost:5000` in dev; in production the API serves the store itself (ADR-025). This keeps auth cookies first-party. |
| `VITE_APP_NAME` | `My Online Store` | Fallback store name, shown until the name saved in **Store settings** loads (or if it cannot be loaded). Also the fixed name in `index.html`, the web manifest and the offline page, which only change on rebuild. |

No secrets may use the `VITE_` prefix — everything with it is bundled into public browser code.

## Server
Validated at startup by `server/src/config/env.js`. Invalid or missing values stop the process and the error lists variable **names only**, never values.

| Variable | Required | Default | Notes |
|---|---|---|---|
| `NODE_ENV` | no | `development` | `development` \| `test` \| `production`. Production disables automatic index builds. |
| `PORT` | no | `5000` | Render sets this itself. |
| `CLIENT_ORIGIN` | **yes** | — | Comma-separated addresses the store is opened from, e.g. `https://my-store.onrender.com`. With one service this is its own address. Must be `https://` in production. Each entry is reduced to its origin (scheme, host, port), so a trailing slash or a pasted page URL still matches what browsers send. |
| `MONGODB_URI` | **yes** | — | Atlas connection string (`mongodb+srv://…`). Atlas clusters are replica sets, so transactions work (ADR-008). |
| `TRUST_PROXY` | no | `0` | Proxy hops to trust for client IP/HTTPS. `0` locally; on Render find it with the [check in the deployment doc](VERCEL_RENDER_DEPLOYMENT.md#trust_proxy). |
| `LOG_LEVEL` | no | `info` | `fatal`…`trace` or `silent`. |
| `ACCESS_TOKEN_SECRET` | **yes** | — | Signs the 15-minute access token (HS256). Random, ≥ 32 characters, **different** in local and production. Rotating it signs everyone out of their access tokens (refresh tokens still work). |
| `IP_HASH_SECRET` | **yes** | — | Keys the hash stored instead of raw IP addresses (sessions, audit log). Random, ≥ 32 characters, the **same** in local and production because they share one database. |
| `APP_URL` | no | first `CLIENT_ORIGIN` | Base URL for links in emails (password reset). |
| `EMAIL_PROVIDER` | no | `console` | `console` prints emails in development and sends nothing in production (a warning is logged at startup). `smtp` sends through the server below (ADR-020). |
| `EMAIL_FROM` | with `smtp` | — | Sender, e.g. `My Online Store <orders@example.com>`; must be allowed by the SMTP account. |
| `SMTP_HOST` | with `smtp` | — | e.g. `smtp-relay.brevo.com`, `smtp.gmail.com`. |
| `SMTP_PORT` | no | `587` | `587` (STARTTLS) or `465` (TLS). |
| `SMTP_SECURE` | no | `false` | `true` for port 465. With `false`, STARTTLS is required — mail is never sent unencrypted. |
| `SMTP_USER` / `SMTP_PASS` | with auth | — | **Secret** (`SMTP_PASS`). Set both or neither. Never logged. |
| `EMAIL_ORDER_UPDATES` | no | `true` with `smtp`, else `false` | Email customers when their order status changes, in addition to in-app notifications. |
| `STORAGE_PROVIDER` | no | `local` | Product images. `local` saves to `server/uploads/` (development only; refused in production; do not use it with the shared production database). `cloudinary` uses the variables below (ADR-015) and is used in both environments. |
| `CLOUDINARY_CLOUD_NAME` | with `cloudinary` | — | Cloudinary console → Settings → API Keys. |
| `CLOUDINARY_API_KEY` | with `cloudinary` | — | |
| `CLOUDINARY_API_SECRET` | with `cloudinary` | — | **Secret.** Signs upload/delete requests on the server; never sent to the browser. |
| `CLOUDINARY_FOLDER` | no | `store` | Upload folder (letters, numbers, `_`, `-`, `/`). The same folder in local and production, since they share the database. |
| `PAYMENT_PROVIDER` | no | `none` | `none` (online payment unavailable), `sandbox` (local fake gateway with a test payment page; refused in production; do not use it with the shared production database), `paymongo` (ADR-018). |
| `PAYMONGO_SECRET_KEY` | with `paymongo` | — | **Secret.** `sk_test_…` or `sk_live_…` from the PayMongo dashboard → Developers. Server only. The `sk_live_` prefix switches signature checks to live mode. |
| `PAYMONGO_WEBHOOK_SECRET` | with `paymongo` | — | **Secret.** `whsk_…`, shown when the webhook is created in PayMongo. Verifies `Paymongo-Signature`. |
| `PAYMONGO_API_URL` | no | `https://api.paymongo.com` | Override only for testing. |

Generate a secret:
```sh
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Refresh tokens are random values stored hashed, so they need no signing secret.

### Not read yet
- `COOKIE_DOMAIN` only if a custom domain is added later.

Each phase adds its variables to `env.js` validation, the tables above and the templates below at the same time.

Keep production secrets in Render environment settings and the provider dashboards. Rotate exposed credentials immediately.

## Templates
Placeholders only. Copy into the file named above each block and fill in the values.

`server/.env` (local):
```sh
# 1. Runtime
NODE_ENV=development
PORT=5000
LOG_LEVEL=info
# 2. URLs and network
CLIENT_ORIGIN=http://localhost:5173
# APP_URL=https://<your-service>.onrender.com
TRUST_PROXY=0
# 3. Database (the production database, shared)
MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/<database>?retryWrites=true&w=majority
# 4. Security secrets
ACCESS_TOKEN_SECRET=<random, different from production>
IP_HASH_SECRET=<random, same as production>
# 5. Product image storage
STORAGE_PROVIDER=cloudinary
CLOUDINARY_CLOUD_NAME=<cloud name>
CLOUDINARY_API_KEY=<api key>
CLOUDINARY_API_SECRET=<api secret>
CLOUDINARY_FOLDER=store
# 6. Online payments
PAYMENT_PROVIDER=none
# 7. Email
EMAIL_PROVIDER=console
```

`server/.env.production` (Render) — same layout, with these differences:
```sh
NODE_ENV=production
# PORT is set by Render
CLIENT_ORIGIN=https://<your-service>.onrender.com
APP_URL=https://<your-service>.onrender.com
# Starting value; raise it with the TRUST_PROXY check in the deployment doc
TRUST_PROXY=1
ACCESS_TOKEN_SECRET=<random, different from local>
# EMAIL_PROVIDER=smtp plus the SMTP_* variables once the SMTP account exists
# PAYMENT_PROVIDER=paymongo plus the PAYMONGO_* variables once PayMongo is set up
```

`client/.env` and `client/.env.production`:
```sh
# 1. API (keep it relative)
VITE_API_BASE_URL=/api/v1
# 2. Branding
VITE_APP_NAME=My Online Store
```
