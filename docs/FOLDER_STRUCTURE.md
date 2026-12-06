# Recommended folder structure

```text
ecommerce-store/
├── CLAUDE.md
├── README.md
├── .gitignore                   # env files are never committed; see docs/ENVIRONMENT_VARIABLES.md
├── docs/
├── prompts/
├── .claude/
│   ├── agents/
│   └── skills/
├── client/
│   ├── index.html
│   ├── vite.config.js
│   └── src/
│       ├── app/                 # router, providers, app bootstrap (Tailwind v4: no tailwind/postcss config files, ADR-010)
│       ├── assets/
│       ├── components/          # shared UI primitives
│       ├── layouts/             # StorefrontLayout, AdminLayout, AuthLayout
│       ├── pages/
│       │   ├── storefront/
│       │   ├── account/
│       │   └── admin/
│       ├── features/
│       │   ├── auth/
│       │   ├── catalog/
│       │   ├── cart/
│       │   ├── checkout/
│       │   ├── orders/
│       │   ├── wishlist/
│       │   └── admin/
│       ├── services/            # API client and endpoint functions
│       ├── hooks/
│       ├── store/               # only shared client state
│       ├── utils/
│       └── styles/
├── server/
│   ├── src/
│   │   ├── config/
│   │   ├── database/
│   │   ├── middleware/
│   │   ├── modules/
│   │   │   ├── auth/
│   │   │   ├── users/
│   │   │   ├── categories/
│   │   │   ├── products/
│   │   │   ├── product-variants/
│   │   │   ├── carts/
│   │   │   ├── wishlists/
│   │   │   ├── addresses/
│   │   │   ├── orders/
│   │   │   ├── payments/
│   │   │   ├── inventory/
│   │   │   ├── vouchers/
│   │   │   ├── reviews/
│   │   │   ├── notifications/
│   │   │   ├── store-settings/
│   │   │   └── audit-logs/
│   │   ├── integrations/
│   │   │   ├── payments/
│   │   │   ├── storage/
│   │   │   └── messaging/
│   │   ├── utils/
│   │   ├── app.js
│   │   └── server.js
│   └── tests/
└── tests/
    └── e2e/
```

Each backend module may contain `*.routes.js`, `*.controller.js`, `*.service.js`, `*.validation.js`, `*.model.js` and tests. Do not create empty files for every possible layer; add only what a module needs.

Keep client feature code grouped by business capability. Do not make one component per tiny markup fragment. Admin pages live in the same app but use protected routes and a distinct layout.
