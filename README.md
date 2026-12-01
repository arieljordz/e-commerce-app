# Single-Store MERN E-Commerce — Claude Code Starter Kit

This package is a **project guidance and planning kit**, not a prebuilt running store. It contains Claude Code instructions, specialist agents, reusable skills, architecture documentation, database design, a proposed folder structure and task prompts.

## Your chosen baseline
- General online store
- React + Vite + JavaScript
- Node.js + Express + JavaScript
- MongoDB Atlas + Mongoose
- Tailwind CSS
- COD + GCash/Maya through a supported payment gateway
- Manual shipping fee and admin-managed fulfillment
- Configurable product variants and SKU-level stock
- Vercel frontend + Render backend
- Modular single-store design with clean seams for possible future multi-vendor expansion

## Quick start
1. Extract this ZIP into your project root or copy the files into the repository.
2. Read `docs/PROJECT_OVERVIEW.md`, `docs/ARCHITECTURE.md` and `docs/DEVELOPMENT_ROADMAP.md`.
3. Put `CLAUDE.md` at the repository root.
4. Copy `.claude/agents/` and `.claude/skills/` into the same paths in your repository.
5. Open the repository in Claude Code.
6. Start with `prompts/00-repository-audit-and-plan.md`.
7. Ask Claude to implement one roadmap phase at a time. Do not ask it to generate the whole application in one enormous task.

## Local development

Requirements: Node.js 22.13+ (see `.nvmrc`), npm 10+, and a MongoDB Atlas dev cluster.

```sh
npm install                              # installs client + server (npm workspaces)
cp server/.env.example server/.env       # then fill in MONGODB_URI and the two secrets (see below)
npm run dev                              # API on :5000 and storefront on :5173
```

Open http://localhost:5173 (storefront), http://localhost:5173/account and http://localhost:5173/admin. The API health check is http://localhost:5173/api/v1/health (proxied to the server).

In Atlas, add your current IP under **Network Access**, create a database user, and copy the `mongodb+srv://` string from **Connect → Drivers** into `MONGODB_URI`.

Fill `ACCESS_TOKEN_SECRET` and `IP_HASH_SECRET` with two different random values (`node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`). The server refuses to start without them. See [docs/ENVIRONMENT_VARIABLES.md](docs/ENVIRONMENT_VARIABLES.md).

### First admin account

There is no public admin sign-up. Create the first admin from the command line (the password is asked for, hidden):

```sh
npm run admin:create -w server -- --email you@example.com --name "Your Name"
```

Run it again to add more admins, or add `--promote` to turn an existing customer account into an admin. Each run is recorded in the audit log.

### Password reset emails in development

Emails are printed in the API's terminal (console email driver) instead of being sent. Copy the reset link from there.

| Command | What it does |
|---|---|
| `npm run dev` | Server (auto-restart) and Vite dev server together |
| `npm run dev:server` / `npm run dev:client` | One side only |
| `npm run lint` | ESLint over the whole repo |
| `npm run format` / `npm run format:check` | Prettier (code only; Markdown docs are excluded) |
| `npm run test` | Vitest for client and server. Server tests use a throwaway in-memory MongoDB (downloaded once, ~75 MB) and never touch Atlas |
| `npm run admin:create -w server -- …` | Create or promote an admin (see above) |
| `npm run db:sync-indexes -w server -- --dry-run` | Show index changes; without `--dry-run` creates missing indexes (production has auto-indexing off) |
| `npm run build` | Production build of the client into `client/dist` |
| `npm start` | Start the API (production) |

CI (`.github/workflows/ci.yml`) runs lint, format check, tests and build on every push to `main` and on pull requests.

> **Adding dependencies:** npm sometimes drops platform-specific optional packages (native bindings for Rolldown and Lightning CSS, used by Vite and Tailwind) from `package-lock.json` when installing. After installing, check that `npm run build` still works and that `git diff package-lock.json` does not remove `@rolldown/binding-*` or `lightningcss-*` entries (CI on Linux needs them). If it does, stop the dev servers, delete `node_modules` and `package-lock.json`, and run `npm install` again.

### Product images in development
With the default `STORAGE_PROVIDER=local`, uploaded images are saved in `server/uploads/` (gitignored) and served at `/uploads` through the Vite proxy. To try Cloudinary locally, set `STORAGE_PROVIDER=cloudinary` and the `CLOUDINARY_*` variables in `server/.env` (see `docs/ENVIRONMENT_VARIABLES.md`). Production always uses Cloudinary.

### Indexes for new collections
Phase 2 adds the `categories`, `products`, `productVariants` and `inventoryMovements` collections; Phase 3 adds `carts`, `wishlists` and a store-wide history index on `inventoryMovements`; Phase 4 adds `addresses`, `orders` and `storeSettings`; Phase 5 adds `payments` and `paymentEvents`; Phase 6 adds `vouchers`, `voucherUsages`, `reviews`, `notifications` and two admin indexes on `orders`. Development builds their indexes on startup. For production, run `npm run db:sync-indexes -w server -- --dry-run`, review, then run it without `--dry-run`.

## Important payment note
GCash and Maya are payment methods, not a universal direct API contract. Select a gateway/provider that supports the methods and merchant onboarding available to your business in the Philippines. Keep provider-specific code behind `PaymentProvider`. Use sandbox credentials first and verify webhook signatures using the provider's official documentation.

This store uses PayMongo (ADR-018). For local development set `PAYMENT_PROVIDER=sandbox` in `server/.env`, then turn on online payment in Admin → Store settings: checkout opens a local test payment page instead of PayMongo. See `docs/VERCEL_RENDER_DEPLOYMENT.md` for the PayMongo setup.

## Suggested repository layout
See `docs/FOLDER_STRUCTURE.md`. Adapt it to your existing repository rather than replacing working code blindly.

## Deployment
See `docs/VERCEL_RENDER_DEPLOYMENT.md`. Keep separate development, preview/staging and production environment variables. Never commit `.env` files.

Before going live, work through the go/no-go report and launch checklist in `docs/RELEASE_READINESS.md`. Production email uses any SMTP account (`EMAIL_PROVIDER=smtp`, see `docs/ENVIRONMENT_VARIABLES.md`).
