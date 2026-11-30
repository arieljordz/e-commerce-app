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
| `CLIENT_ORIGIN` | **yes** | — | Comma-separated allowed browser origins for CORS, e.g. `https://my-store.vercel.app`. |
| `MONGODB_URI` | **yes** | — | Atlas connection string (`mongodb+srv://…`). Atlas clusters are replica sets, so transactions work (ADR-008). |
| `TRUST_PROXY` | no | `0` | Proxy hops to trust for client IP/HTTPS. `0` locally; set on Render (see deployment doc). |
| `LOG_LEVEL` | no | `info` | `fatal`…`trace` or `silent`. |

### Added in later phases (not read yet)
- Phase 1 (auth): access/refresh token signing secrets; `COOKIE_DOMAIN` only if a custom domain is added later.
- Phase 2 (images): `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`.
- Phase 5 (payments): `PAYMENT_PROVIDER`, `PAYMENT_SECRET_KEY`, `PAYMENT_PUBLIC_KEY` (only if the provider needs a browser-safe key), `PAYMENT_WEBHOOK_SECRET`.
- `EMAIL_PROVIDER_*` only if email is enabled.

Each phase adds its variables to `env.js` validation and `server/.env.example` at the same time.

Maintain `.env.example` files with placeholders, not real values. Keep secrets in Render environment settings and the provider dashboard. Rotate exposed credentials immediately.
