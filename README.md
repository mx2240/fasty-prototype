# FASTY Grocery Commerce & Delivery Prototype

An interactive evaluation prototype for a grocery delivery business launching in **Kumasi, Ghana**.
This repository now contains a public FASTY presentation landing page, a separated customer
storefront and demo ordering journey, and role-based operational workspaces built on the working
foundation: React/Vite frontend, Express/Mongoose API, reusable UI components, simulated demo roles,
sample catalogue, centralized validation/errors, and a four-preset runtime theme system.

> **Prototype guardrails:** all customers, products, addresses, orders and sessions are fictional
> sample data. Payments are simulated. No real credentials, payment keys, or customer information
> are included.

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | React 18, Vite, Tailwind CSS, React Router, Lucide React |
| Backend | Node.js, Express, Mongoose (MongoDB), Zod |
| Theme | Shared preset definitions + CSS custom properties consumed by Tailwind |

## Folder structure

```text
.
├── package.json                 # Root dev orchestration (concurrently)
├── shared/themePresets.js       # Single source of truth for the 4 theme presets
├── server/
│   ├── .env.example
│   └── src/
│       ├── index.js             # Server bootstrap + graceful shutdown
│       ├── app.js               # Express app factory
│       ├── config/              # env.js, db.js, seed.js
│       ├── models/              # Mongoose schemas: Product, User, Order, ThemeSetting
│       ├── data/sampleData.js   # Fictional Kumasi catalogue & demo profiles
│       ├── repositories/        # Memory / MongoDB data access + demo sessions
│       ├── config/checkout.js   # Demo fee, sample Kumasi areas, simulated payments
│       ├── controllers/         # health, catalog, auth, theme, orders
│       ├── routes/              # /api/v1 route modules
│       ├── middleware/          # Zod validation, demo RBAC, API not-found
│       ├── errors/              # Centralized error handler
│       ├── test/                # API integration tests (node:test)
│       └── utils/               # ApiError, ApiResponse, asyncHandler
└── client/
   ├── .env.example
    ├── vite.config.js           # Dev proxy for /api + shared/ access
    ├── tailwind.config.js       # Brand tokens mapped to CSS variables
    ├── test/                    # Cart math + SSR route smoke tests (node:test)
   └── src/
        ├── api/                 # Fetch client + endpoint helpers
        ├── components/          # ui/, layout/, catalog/, orders/, theme/
        ├── config/              # Sample Kumasi areas & curated sections
        ├── context/             # CartContext (localStorage), ToastContext
        ├── hooks/useApi.js
         ├── pages/               # Landing, storefront, browse, cart, checkout, orders, account
        ├── styles/themes.css    # Default first-paint CSS variables
        ├── theme/               # ThemeProvider, useTheme, themeUtils
        └── utils/               # cartMath, orderStorage
```

## Architecture overview

- **Separated apps:** `client/` and `server/` are independent npm projects; the root `package.json`
  runs both concurrently for development.
- **Database mode:** Mongoose schemas define the production data model. `DB_MODE=mongodb` connects
  to `MONGODB_URI` and seeds the sample catalogue automatically. `DB_MODE=memory` (default) runs the
  same repository interfaces against seeded in-memory sample data so the prototype works without a
  local MongoDB server.
- **Validation & errors:** request schemas are validated with Zod in middleware; all errors flow to
  `server/src/errors/errorHandler.js` for consistent JSON responses.
- **Simulated authorization:** demo profiles (Customer, Admin, Warehouse, Rider) are selected without
  passwords in local development. A random in-memory `demoToken` is sent as `x-demo-token` and
  checked by backend role middleware. Production defaults disable demo login; a controlled staging
  key can gate it when explicitly enabled. This is **not** production authentication.
- **Theme system:** `shared/themePresets.js` provides FASTY Pink (default), Fresh Green, Ocean Blue
  and Royal Purple. `ThemeProvider` applies RGB-channel CSS variables (`--brand-primary-rgb`, etc.)
  to `document.documentElement`, which Tailwind consumes via `rgb(var(--...) / <alpha-value>)` so
  opacity modifiers work everywhere. Anyone can preview; only an admin can persist the active theme
  via `PUT /api/v1/theme`. Theme Studio remains accessible at `/#theme-studio`.
- **Customer storefront:** local artwork (`ProductVisual`, `HeroBasket`) renders the 12 fictional
  products without external image dependencies. `CartContext` stores only `[{ productId, quantity }]`
  in `localStorage['fasty.cart.v1']` and resolves all prices, stock and totals from `/api/v1/catalog`
  and `/api/v1/orders/config`. Header badge, product cards and basket stay synchronized.
- **Server-authoritative demo orders:** `POST /api/v1/orders` validates inputs with Zod, resolves
  catalogue prices/stock on the server, ignores client-supplied prices/totals/identity, applies a
  labelled demo delivery fee (`GHS 12.00`, pickup `GHS 0.00`), marks every payment as simulated and
  issues a unique `FST-YYYYMMDD-XXXXXX` reference. Orders persist through the existing memory or
  MongoDB repositories. The cart is cleared only after a successful order response.
- **Public presentation layer:** `/` is a public landing page with no staff links in its primary
  navigation. `/demo` opens the customer demonstration storefront; `/shop` opens the catalogue.

## Setup

### Prerequisites
- Node.js 18+ (Node 24 tested)
- npm 10+

### 1. Install dependencies

```bash
npm run install:all
```

### 2. Environment configuration (optional for default memory mode)

```bash
cp server/.env.example server/.env
cp client/.env.example client/.env
```

Defaults work out of the box with `DB_MODE=memory`.

To use a real MongoDB instance, set in `server/.env`:

```env
DB_MODE=mongodb
MONGODB_URI=mongodb://127.0.0.1:27017/fasty_prototype
```

### 3. Run both apps

```bash
npm run dev
```

- Frontend: http://localhost:5173
- API: http://localhost:4000/api/v1/health
- Public landing: http://localhost:5173/
- Customer demo: http://localhost:5173/demo (catalogue `/shop`, basket `/cart`, checkout `/checkout`, tracking `/track`)

Or run them separately:

```bash
npm run dev:server
npm run dev:client
```

### 4. Production-style client build

```bash
npm run build
```

### 5. Automated tests

```bash
npm test
```

Uses Node's built-in `node:test` runner (no extra dependencies): API integration tests for the
foundation and simulated ordering flow (`server/test/api.test.js`), cart math unit tests
(`client/test/cartMath.test.js`), and React SSR route smoke tests (`client/test/routes.test.js`).

## Client demonstration

Follow [`DEMO_GUIDE.md`](./DEMO_GUIDE.md) for the recommended client meeting sequence. It covers
the customer storefront, warehouse fulfilment, admin rider assignment, rider completion, customer
tracking, cancellation review and the optional pickup path.

The default memory mode intentionally starts with a clean catalogue and no active orders. This
avoids presenting stale or misleading operational records. Restarting the server is the reliable
presentation reset: it clears demo sessions, orders, reservations and activity history while
restoring the fictional catalogue and four demo profiles.

### Demo accounts

| Role | Name | Email |
| --- | --- | --- |
| Customer | Kwame Mensah (Demo Customer) | `customer.demo@fasty.example` |
| Admin | Ama Serwaa (Demo Admin) | `admin.demo@fasty.example` |
| Warehouse | Akosua Boateng (Demo Warehouse) | `warehouse.demo@fasty.example` |
| Rider | Yaw Osei (Demo Rider) | `rider.demo@fasty.example` |

The role selector is a simulated profile switcher with no password. Backend role guards still
protect admin, warehouse and rider endpoints; switching the client selector does not grant
unauthorized API access.

## Staging deployment architecture

Staging runs as two separately hosted services plus a dedicated staging database. This repository
does not create, configure or deploy any of them.

1. **Frontend (Vercel):** the React/Vite client is deployed as a static Vercel project built from
   `client/`. The only Vercel configuration in this repository is `client/vercel.json`, which
   rewrites every route to `/index.html` so `/demo`, `/shop`, `/cart`, `/checkout`, `/admin/*`,
   `/warehouse/*` and `/rider/*` refresh through the SPA entry point. There is **no root
   `vercel.json`**, and the Express API is **not** deployed to Vercel.
2. **Backend (Render):** `server/` runs as a separate Render web service exposing the Express API
   on its own HTTPS domain. The API lives under `/api/v1` on that domain.
3. **Database:** the Render backend connects to a dedicated staging MongoDB database
   (`DB_MODE=mongodb` + `MONGODB_URI`). It must never point at the production database.

Current staging endpoints:

| Item | Value |
| --- | --- |
| Frontend URL | `https://fasty-staging.vercel.app` |
| Backend URL | `https://fasty-backend-staging-9qv4.onrender.com` |
| API base | `https://fasty-backend-staging-9qv4.onrender.com/api/v1` |

> **Verification note:** these values describe the intended staging topology. Dashboard state
> (Vercel project settings, Render environment variables, which MongoDB database is selected) is
> **not verified** by this document — every setting must be checked directly in the Vercel and
> Render hosting dashboards before a demonstration.

### Required staging environment variables

Frontend and backend are configured independently. Backend secrets never belong in Vercel.

| Host | Variable | Purpose |
| --- | --- | --- |
| Vercel (frontend) | `VITE_API_BASE_URL` | Public HTTPS API base, baked in **at build time**; staging value is `https://fasty-backend-staging-9qv4.onrender.com/api/v1` |
| Render (backend) | `DB_MODE` | `mongodb` for persistent staging storage |
| Render (backend) | `MONGODB_URI` | Private connection string for the **staging** MongoDB database; never in Vercel or any `VITE_*` variable |
| Render (backend) | `CLIENT_ORIGIN` | Exact deployed Vercel origin for CORS; staging value is `https://fasty-staging.vercel.app` |
| Render (backend) | `HOST`, `PORT`, `NODE_ENV` | Runtime binding and environment label |
| Render (backend) | `DEMO_AUTH_ENABLED` | Configuration guidance (not a verified Render dashboard value): `false` for public deployments — never expose unrestricted demo authentication; `true` only for a protected staging demo that requires a strong server-only `DEMO_ACCESS_KEY` |
| Render (backend) | `DEMO_ACCESS_KEY` | Private server-only gate when built-in demo login is enabled |
| Render (backend) | `SESSION_TTL_MS` | Demo session lifetime in milliseconds |
| Render (backend) | `API_RATE_LIMIT_WINDOW_MS`, `API_RATE_LIMIT_MAX` | API request throttle |
| Render (backend) | `AUTH_RATE_LIMIT_MAX` | Demo-login throttle |

**Build-time frontend configuration:** `client/src/api/client.js` reads
`import.meta.env.VITE_API_BASE_URL` when the client bundle is built. The variable must therefore be
set in the Vercel project's environment settings **before each build**, and the frontend must be
rebuilt for a change to take effect. Vite inlines it into the public bundle, so it is public
configuration, not a secret: it must be the Render API base above, with `/api/v1` included exactly
once. Never place MongoDB URIs, tokens or credentials in any `VITE_*` variable.

**CORS:** `server/src/app.js` allows only the origins parsed from `CLIENT_ORIGIN` (a
comma-separated list), so `CLIENT_ORIGIN` must exactly match the deployed Vercel origin, including
scheme. A mismatch causes browser CORS failures even when the API itself is healthy.

**Database:** `server/src/config/env.js` requires a valid `MONGODB_URI` whenever `DB_MODE=mongodb`
(and refuses to start with `NODE_ENV=production` otherwise). The staging `MONGODB_URI` must target
the intended **staging** MongoDB database — never the production one — because the startup seed
writes the fictional catalogue, demo users and theme data into it.

### Staging vs production settings

| Setting | Staging | Production (not configured by this repository) |
| --- | --- | --- |
| Frontend | Vercel project `fasty-staging.vercel.app` | Separate frontend project/domain |
| Backend | Render service `fasty-backend-staging-9qv4.onrender.com` | Separate backend service |
| `VITE_API_BASE_URL` | Staging Render API base | Production API base |
| `CLIENT_ORIGIN` | `https://fasty-staging.vercel.app` | Exact production frontend origin |
| `MONGODB_URI` | Staging MongoDB database only | Production database — never reused for staging |
| `DEMO_AUTH_ENABLED` | `false` for public deployments; `true` only for a protected staging demo with a strong `DEMO_ACCESS_KEY` | `false` unless gated by an access gateway |

These rows are configuration guidance for the intended staging topology, not verified live Render
dashboard settings: public deployments must not expose unrestricted demo authentication, and a
protected staging demo may enable it only together with a strong server-only `DEMO_ACCESS_KEY`.
Confirm the actual value in the Render dashboard before any demonstration.

Actual MongoDB URIs, credentials, tokens and other secret values are intentionally never written
down here or in any committed file. Memory mode (`DB_MODE=memory`) is for local walkthroughs only:
it is not persistent across restarts and is not used for staging.

See [`DEPLOYMENT_CHECKLIST.md`](./DEPLOYMENT_CHECKLIST.md) for the staging setup checklist, the
staging smoke test and stop conditions. No provider accounts or services are created automatically.

### Security assessment and deployment blockers

- Local development keeps the convenient fictional profile selector. In production,
  `DEMO_AUTH_ENABLED` defaults to false, and public deployments should not expose unrestricted demo
  authentication at all; enabling it is permitted only for a protected staging demo behind a strong,
  server-only `DEMO_ACCESS_KEY`. As with the tables above, this is configuration guidance rather
  than a statement of verified live Render dashboard settings.
- Staff routes are protected by backend `requireRole` middleware. Frontend route protection is only
  a UX layer and is not relied on for authorization.
- Customer-owned order lookup requires a valid customer session and ownership. Guest prototype
  orders remain reference-readable for the local checkout contract.
- Public and customer order lookup excludes the rider delivery PIN. Operational admin responses
  retain the PIN for the controlled workflow.
- API and demo-login rate limiting, Helmet headers, exact-origin CORS and session expiry are now
  enabled in the API.
- There is still no production identity provider, persistent session store, CSRF strategy, audit
  security hardening, secret rotation workflow or account recovery.
- Before public internet access, use an external identity/access gateway for staff routes and
  replace passwordless demo login with real authentication.

These are deployment blockers for a real service, not blockers for a controlled fictional demo.
No production services, credentials or paid resources are created by this repository.

## Customer demo journey

1. **Browse** the public landing page at `/`, then open the customer demonstration at `/demo`.
   The demo storefront includes the pink/white "FASTY Pink" homepage (hero, categories, popular/fresh/special
    offers/recommended sections, banners, footer) and `/shop` with category filters, name search and
   sorting. Open `/products/:slug` for description, unit, stock, price and quantity selection.
2. **Basket** (`/cart`): quantity +/-, remove, subtotal, labelled demo delivery fee, total, empty
   state and localStorage persistence.
3. **Demo checkout** (`/checkout`): fictional name/phone/address, sample Kumasi delivery area,
   delivery or pickup, optional notes, and one of four explicitly simulated Ghanaian payment
   options (`momo_mtn_simulated`, `momo_telecel_simulated`, `card_simulated`,
   `cash_on_delivery_simulated`). No Paystack, credentials or real charge.
4. **Confirmation & tracking**: `/orders/:orderNumber/confirmation` shows the reference, items,
    quantities, total, simulated payment status and current status;
    `/orders/:orderNumber` shows the shared fulfilment timeline through delivered or cancelled
    (no real GPS), and `/track` allows lookup by reference.

All 4 theme presets can be previewed at `/#theme-studio`. Sample location selection and profile
switching are local/demo only; no real delivery coverage, customer data or contact details are
configured.

## API endpoints (v1)

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/v1/health` | Service status, database mode, prototype flags |
| GET | `/api/v1/catalog` | Sample products; optional `?category=&search=` |
| GET | `/api/v1/catalog/categories` | Distinct sample categories |
| GET | `/api/v1/catalog/:id` | Product by id or slug |
| GET | `/api/v1/auth/demo-users` | Fictional demo profiles |
| GET | `/api/v1/auth/demo-config` | Whether controlled demo authentication is enabled |
| POST | `/api/v1/auth/demo-login` | `{ "email": "admin.demo@fasty.example" }` → `demoToken` |
| GET | `/api/v1/auth/me` | Requires `x-demo-token` |
| POST | `/api/v1/auth/demo-logout` | Requires `x-demo-token` |
| GET | `/api/v1/theme` | Active theme + all presets |
| PUT | `/api/v1/theme` | Admin only: `{ "themeId": "fresh-green" }` |
| GET | `/api/v1/orders/config` | Demo fee, sample Kumasi areas, simulated payment options |
| POST | `/api/v1/orders` | Create a simulated order (server-authoritative pricing) |
| GET | `/api/v1/orders/:orderNumber` | Retrieve an order by `FST-YYYYMMDD-XXXXXX` |
| POST | `/api/v1/orders/:orderNumber/cancel` | Customer cancellation or admin-review request |
| GET | `/api/v1/admin/cancellations` | Admin-only pending cancellation requests |
| POST | `/api/v1/admin/orders/:orderNumber/cancellation` | Admin-only approve/reject cancellation |
| GET | `/api/v1/warehouse/overview` | Warehouse queues and inventory summary |
| POST | `/api/v1/warehouse/orders/:orderNumber/claim` | Claim an incoming order for picking |
| POST | `/api/v1/warehouse/orders/:orderNumber/pick/:productId` | Record picked quantity or unavailable/damaged/short issue |
| POST | `/api/v1/warehouse/orders/:orderNumber/ready` | Mark packed order ready for dispatch or pickup |
| POST | `/api/v1/warehouse/orders/:orderNumber/pickup` | Complete simulated customer pickup verification |
| POST | `/api/v1/warehouse/orders/:orderNumber/handover` | Record dispatch handover |
| GET | `/api/v1/admin/deliveries` | Admin-only eligible delivery queue |
| POST | `/api/v1/admin/deliveries/:orderNumber/assign` | Assign an active rider |
| GET | `/api/v1/rider/deliveries` | Rider's assigned deliveries only |
| POST | `/api/v1/rider/deliveries/:orderNumber/collect` | Verify and collect warehouse bags |
| POST | `/api/v1/rider/deliveries/:orderNumber/deliver` | Complete delivery with simulated PIN |

Sample demo emails: `admin.demo@fasty.example`, `customer.demo@fasty.example`,
`warehouse.demo@fasty.example`, `rider.demo@fasty.example`.

Example `POST /api/v1/orders` body:

```json
{
  "customerName": "Kwame Mensah (Sample)",
  "customerPhone": "000-000-0000",
  "fulfilmentMethod": "delivery",
  "deliveryArea": "Adum, Kumasi",
  "deliveryAddress": "Sample Street, Adum (fictional)",
  "paymentMethod": "momo_mtn_simulated",
  "items": [{ "productId": "prd-plantain", "quantity": 2 }]
}
```

## Current status & verified workflows

Implemented and covered in the prototype:

- Customer storefront, checkout, order tracking and cancellation.
- Admin dashboard, order management, cancellation review, inventory and rider assignment.
- Warehouse claiming, picking, shortage/damage reporting, bagging, packing, pickup and dispatch handover.
- Rider assignment, bag verification, rider-confirmed collection (which automatically sets the
  order to `out_for_delivery`), delivery PIN verification and issue reporting. Delivery
  progression is rider-controlled: the admin order-detail UI offers no manual **Start delivery**
  or **Mark delivered** action, and the admin status endpoint rejects those transitions.
- Inventory reservation at checkout, exactly-once cancellation release, and stock/reservation
  settlement when pickup or delivery is completed.
- Four runtime theme presets and responsive customer, admin, warehouse and rider interfaces.

`npm test` runs the memory-mode API suite and client tests. The API suite includes the complete
delivery workflow, pickup workflow, cancellation decisions, role guards, inventory reservation
release/settlement and warehouse activity checks. `npm run build` creates the production client
bundle.

## Manual browser QA checklist

When browser automation is unavailable, verify these paths at desktop and narrow mobile widths:

1. Sign in as each sample role and confirm navigation exposes only that role's workspace.
2. Browse, search, filter, add to basket, change quantities, visit the empty basket, and submit both
   delivery and pickup checkout journeys.
3. Open tracking from confirmation, refresh it, try cancellation reasons/notes, and verify direct,
   pending, rejected and already-completed messages.
4. As warehouse staff, process an order through claim, pick, issue handling, bags, packing, ready,
   pickup or handover; check loading, empty and error states.
5. As admin, review cancellation requests, approve/reject with notes, inspect inventory movements,
   and assign only an active rider after handover.
6. As rider, verify assigned-delivery visibility, wrong-bag/PIN errors, long issue notes, collection,
   delivery completion and the empty-delivery state.
7. Switch every theme preset and check contrast, cards, forms, tables and mobile navigation.
8. Check broken-link behavior and API error feedback with the backend stopped.

Real payment processing and refunds, live GPS tracking, real-time push notifications, physical
barcode scanners/printers, digital scales, production authentication/security configuration,
production delivery coverage, production notifications and real customer data remain explicitly
out of scope.
