# Environment variables

Use separate values for local, preview/staging and production. Never commit `.env`.

Templates: `client/.env.example` and `server/.env.example`. Copy `server/.env.example` to `server/.env` for local development. The client works without a `.env` file because the defaults are correct for local development.

## Client (Vite; public values only)
| Variable | Default | Notes |
|---|---|---|
| `VITE_API_BASE_URL` | `/api/v1` | Keep it **relative**. Vite proxies `/api` to `localhost:5000` in dev; `client/vercel.json` rewrites `/api` to Render in production. This keeps auth cookies first-party (ADR-007). |
| `VITE_APP_NAME` | `My Online Store` | Shown in the header/footer. |

No secrets may use the `VITE_` prefix — everything with it is bundled into public browser code.

## Server
Validated at startup by `server/src/config/env.js`. Invalid or missing values stop the process and the error lists variable **names only**, never values.

| Variable | Required | Default | Notes |
|---|---|---|---|
| `NODE_ENV` | no | `development` | `development` \| `test` \| `production`. Production disables automatic index builds. |
| `PORT` | no | `5000` | Render sets this itself. |
| `CLIENT_ORIGIN` | **yes** | — | Comma-separated allowed browser origins for CORS, e.g. `https://my-store.vercel.app`. Must be `https://` in production. Each entry is reduced to its origin (scheme, host, port), so a trailing slash or a pasted page URL still matches what browsers send. |
| `MONGODB_URI` | **yes** | — | Atlas connection string (`mongodb+srv://…`). Atlas clusters are replica sets, so transactions work (ADR-008). |
| `TRUST_PROXY` | no | `0` | Proxy hops to trust for client IP/HTTPS. `0` locally; set on Render (see deployment doc). |
| `LOG_LEVEL` | no | `info` | `fatal`…`trace` or `silent`. |
| `ACCESS_TOKEN_SECRET` | **yes** | — | Signs the 15-minute access token (HS256). Random, ≥ 32 characters, different per environment. Rotating it signs everyone out of their access tokens (refresh tokens still work). |
| `IP_HASH_SECRET` | **yes** | — | Keys the hash stored instead of raw IP addresses (sessions, audit log). Random, ≥ 32 characters. |
| `APP_URL` | no | first `CLIENT_ORIGIN` | Base URL for links in emails (password reset). |
| `EMAIL_PROVIDER` | no | `console` | `console` prints emails in development and sends nothing in production (a warning is logged at startup). `smtp` sends through the server below (ADR-020). |
| `EMAIL_FROM` | with `smtp` | — | Sender, e.g. `My Online Store <orders@example.com>`; must be allowed by the SMTP account. |
| `SMTP_HOST` | with `smtp` | — | e.g. `smtp-relay.brevo.com`, `smtp.gmail.com`. |
| `SMTP_PORT` | no | `587` | `587` (STARTTLS) or `465` (TLS). |
| `SMTP_SECURE` | no | `false` | `true` for port 465. With `false`, STARTTLS is required — mail is never sent unencrypted. |
| `SMTP_USER` / `SMTP_PASS` | with auth | — | **Secret** (`SMTP_PASS`). Set both or neither. Never logged. |
| `EMAIL_ORDER_UPDATES` | no | `true` with `smtp`, else `false` | Email customers when their order status changes, in addition to in-app notifications. |
| `STORAGE_PROVIDER` | no | `local` | Product images. `local` saves to `server/uploads/` (development only; refused in production). `cloudinary` uses the variables below (ADR-015). |
| `CLOUDINARY_CLOUD_NAME` | with `cloudinary` | — | Cloudinary console → Settings → API Keys. |
| `CLOUDINARY_API_KEY` | with `cloudinary` | — | |
| `CLOUDINARY_API_SECRET` | with `cloudinary` | — | **Secret.** Signs upload/delete requests on the server; never sent to the browser. |
| `CLOUDINARY_FOLDER` | no | `store` | Upload folder (letters, numbers, `_`, `-`, `/`). Use one per environment, e.g. `store-dev` and `store-prod`. |
| `PAYMENT_PROVIDER` | no | `none` | `none` (online payment unavailable), `sandbox` (local fake gateway with a test payment page; refused in production), `paymongo` (ADR-018). |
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

Each phase adds its variables to `env.js` validation and `server/.env.example` at the same time.

Maintain `.env.example` files with placeholders, not real values. Keep secrets in Render environment settings and the provider dashboard. Rotate exposed credentials immediately.
