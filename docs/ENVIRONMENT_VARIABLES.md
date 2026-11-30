# Environment variables

Use separate values for local, preview/staging and production. Never commit `.env`.

## Client (Vite; public values only)
- `VITE_API_BASE_URL`
- `VITE_APP_NAME`
No secrets may use the `VITE_` prefix.

## Server
- `NODE_ENV`
- `PORT`
- `CLIENT_ORIGIN`
- `MONGODB_URI`
- `SESSION_SECRET` or access/refresh signing secrets (depending on selected auth design)
- `COOKIE_DOMAIN` (production only if needed)
- `CLOUDINARY_CLOUD_NAME`
- `CLOUDINARY_API_KEY`
- `CLOUDINARY_API_SECRET`
- `PAYMENT_PROVIDER`
- `PAYMENT_SECRET_KEY`
- `PAYMENT_PUBLIC_KEY` (only if provider requires a browser-safe key)
- `PAYMENT_WEBHOOK_SECRET`
- `EMAIL_PROVIDER_*` (only if email is enabled)
- `LOG_LEVEL`

Maintain `.env.example` with placeholders, not real values. Validate required variables at startup. Keep secrets in Render environment settings and the provider dashboard. Rotate exposed credentials immediately.
