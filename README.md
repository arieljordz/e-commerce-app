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
cp server/.env.example server/.env       # then fill in MONGODB_URI from Atlas
npm run dev                              # API on :5000 and storefront on :5173
```

Open http://localhost:5173 (storefront), http://localhost:5173/account and http://localhost:5173/admin. The API health check is http://localhost:5173/api/v1/health (proxied to the server).

In Atlas, add your current IP under **Network Access**, create a database user, and copy the `mongodb+srv://` string from **Connect → Drivers** into `MONGODB_URI`.

| Command | What it does |
|---|---|
| `npm run dev` | Server (auto-restart) and Vite dev server together |
| `npm run dev:server` / `npm run dev:client` | One side only |
| `npm run lint` | ESLint over the whole repo |
| `npm run format` / `npm run format:check` | Prettier (code only; Markdown docs are excluded) |
| `npm run test` | Vitest for client and server (no database needed) |
| `npm run build` | Production build of the client into `client/dist` |
| `npm start` | Start the API (production) |

CI (`.github/workflows/ci.yml`) runs lint, format check, tests and build on every push to `main` and on pull requests.

## Important payment note
GCash and Maya are payment methods, not a universal direct API contract. Select a gateway/provider that supports the methods and merchant onboarding available to your business in the Philippines. Keep provider-specific code behind `PaymentProvider`. Use sandbox credentials first and verify webhook signatures using the provider's official documentation.

## Suggested repository layout
See `docs/FOLDER_STRUCTURE.md`. Adapt it to your existing repository rather than replacing working code blindly.

## Deployment
See `docs/VERCEL_RENDER_DEPLOYMENT.md`. Keep separate development, preview/staging and production environment variables. Never commit `.env` files.
