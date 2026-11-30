# Vercel + Render + MongoDB Atlas deployment

## Frontend — Vercel
- Import the client repository or configure the monorepo root as `client`.
- Build command: `npm run build`.
- Output directory: `dist`.
- Configure `VITE_API_BASE_URL` for the target API.
- Add SPA rewrite to `index.html` for client-side routes.
- Configure production domain and preview environment separately.

## Backend — Render
- Create a Node web service using `server` as root directory if monorepo.
- Build/install command based on server package scripts; start with `npm start`.
- Set `NODE_ENV=production`, `PORT` as expected by Render, `CLIENT_ORIGIN`, `MONGODB_URI` and secrets.
- Configure health check endpoint (e.g. `/health`).
- Restrict CORS to known frontend origins.
- Ensure proxy/cookie settings are correct behind Render's proxy.

## MongoDB Atlas
- Use separate databases/users for dev and production.
- Restrict network access appropriately; avoid broad IP access if deployment networking permits.
- Enable backups appropriate to business risk.
- Verify transaction support on selected cluster/tier.
- Create indexes through controlled application migrations/startup strategy, not ad hoc production shell commands.

## Launch checks
- HTTPS everywhere.
- Correct CORS and cookie flags.
- Secrets are not in Git or client bundle.
- Payment gateway sandbox verified before production credentials.
- Webhook endpoint is public but signature-verified and rate-limited appropriately.
- Backups and restore procedure tested.
- Logging/monitoring and error reporting configured.
- Rollback procedure documented.
