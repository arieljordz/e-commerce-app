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
- One Render web service for the store and the API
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

Requirements: Node.js 22.13+ (see `.nvmrc`), npm 10+, access to the production MongoDB Atlas database and a Cloudinary account.

> **Local development uses the production database** (ADR-022). Anything you create, edit or delete locally changes the live store. Never run `npm run db:seed-sample` or set `PAYMENT_PROVIDER=sandbox` with this setup.

```sh
npm install                              # installs client + server (npm workspaces)
# create server/.env from the template in docs/ENVIRONMENT_VARIABLES.md, then fill it in
npm run dev                              # API on :5000 and storefront on :5173
```

Open http://localhost:5173 (storefront), http://localhost:5173/account and http://localhost:5173/admin. The API health check is http://localhost:5173/api/v1/health (proxied to the server).

There are no `.env.example` files: [docs/ENVIRONMENT_VARIABLES.md](docs/ENVIRONMENT_VARIABLES.md) lists the env files, their section order and copy-ready templates. `client/.env` is optional.

In Atlas, add your current IP under **Network Access** and copy the production `mongodb+srv://` string from **Connect → Drivers** into `MONGODB_URI`.

Fill `ACCESS_TOKEN_SECRET` with a random value different from production (`node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`) and `IP_HASH_SECRET` with the **same** value production uses. Fill the `CLOUDINARY_*` keys from the Cloudinary console. The server refuses to start without them.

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
| `npm run test:e2e` | Playwright browser tests on a temporary in-memory database, never Atlas. Run `npx playwright install chromium` once first (see `docs/TEST_STRATEGY.md`) |
| `npm run db:sync-indexes -w server -- --dry-run` | Show index changes; without `--dry-run` creates missing indexes (production has auto-indexing off) |
| `npm run db:sample-photos -w server -- --apply` | Replace the sample products' placeholder images with stock photos (dry run without `--apply`; see `docs/SAMPLE_PRODUCT_PHOTOS.md`) |
| `npm run backup -w server` | Save a backup of the whole store in `server/backups/` (see [Backup and restore](#backup-and-restore)) |
| `npm run restore -w server -- <file> <new database>` | Restore a backup into a new, empty database |
| `npm run build` | Production build of the client into `client/dist` |
| `npm start` | Start the API; with `NODE_ENV=production` it also serves the built client |

CI (`.github/workflows/ci.yml`) runs lint, format check, tests, build and the browser tests on every push to `main` and on pull requests.

> **Adding dependencies:** npm sometimes drops platform-specific optional packages (native bindings for Rolldown and Lightning CSS, used by Vite and Tailwind) from `package-lock.json` when installing. After installing, check that `npm run build` still works and that `git diff package-lock.json` does not remove `@rolldown/binding-*` or `lightningcss-*` entries (CI on Linux needs them). If it does, stop the dev servers, delete `node_modules` and `package-lock.json`, and run `npm install` again.

### Product images in development
Local development uses `STORAGE_PROVIDER=cloudinary`, like production: the database is shared, so every image URL must load on the live site. `STORAGE_PROVIDER=local` (saves to `server/uploads/`, served at `/uploads` through the Vite proxy) only suits a separate development database.

### Indexes for new collections
Phase 2 adds the `categories`, `products`, `productVariants` and `inventoryMovements` collections; Phase 3 adds `carts`, `wishlists` and a store-wide history index on `inventoryMovements`; Phase 4 adds `addresses`, `orders` and `storeSettings`; Phase 5 adds `payments` and `paymentEvents`; Phase 6 adds `vouchers`, `voucherUsages`, `reviews`, `notifications` and two admin indexes on `orders`. Development builds their indexes on startup. For production, run `npm run db:sync-indexes -w server -- --dry-run`, review, then run it without `--dry-run`.

## Backup and restore

**In the admin** (Admin → Backup):
- **Back up:** type your password and press **Download a backup**. The file holds private data, so keep it somewhere safe.
- **Restore:** choose the file, compare the counts, download the store as it is now (your way back), then type `RESTORE` and your password. A restore **replaces everything**; it does not merge. Shoppers can look around but cannot order meanwhile, and have to sign in again afterwards.

**What is in the file:** products, categories, customers (with password hashes), addresses, orders, payments, vouchers, stock movements, reviews, carts, wishlists, notifications, settings and the audit log. **Not in it:** product photos (they stay in Cloudinary), admin accounts, sign-in sessions, password reset links and environment variables.

**From the command line**, for losing the whole database:

```sh
npm run backup -w server                              # saves server/backups/ecommerce-store-<date>.jsonl.gz
npm run restore -w server -- <file> store-recovered   # only into a new, empty database
```

This backup also holds the admin accounts. Both commands use the database server in `MONGODB_URI`; after a restore, put the new database name there and restart. Keep copies away from this computer, and keep the environment variables somewhere safe too: the store cannot run without them.

Limits: the admin page takes files up to 100 MB (400 MB unzipped), and the database needs room for a second copy during a restore. Details: ADR-028 in `docs/DECISIONS.md`.

## Important payment note
GCash and Maya are payment methods, not a universal direct API contract. Select a gateway/provider that supports the methods and merchant onboarding available to your business in the Philippines. Keep provider-specific code behind `PaymentProvider`. Use sandbox credentials first and verify webhook signatures using the provider's official documentation.

This store uses PayMongo (ADR-018). The `sandbox` provider (a local test payment page instead of PayMongo) only suits a separate development database. With the shared production database keep `PAYMENT_PROVIDER=none` locally: sandbox payments would create fake paid orders in live data. See `docs/VERCEL_RENDER_DEPLOYMENT.md` for the PayMongo setup.

## Suggested repository layout
See `docs/FOLDER_STRUCTURE.md`. Adapt it to your existing repository rather than replacing working code blindly.

## Deployment
See `docs/VERCEL_RENDER_DEPLOYMENT.md`. Production server values are kept in `server/.env.production` as a reference copy and set in Render; the recommended setup is one Render service that serves the store and the API (ADR-025), so client values are set there too. Never commit env files.

Before going live, work through the go/no-go report and launch checklist in `docs/RELEASE_READINESS.md`. Production email uses any SMTP account (`EMAIL_PROVIDER=smtp`, see `docs/ENVIRONMENT_VARIABLES.md`).
