# FASTY Grocery Commerce & Delivery Prototype

An interactive evaluation prototype for a grocery delivery business launching in **Kumasi, Ghana**.
This repository now contains the **customer storefront and demo ordering journey** built on the
working foundation: separated React/Vite frontend, Express/Mongoose API, reusable UI components,
simulated demo roles, sample catalogue, centralized validation/errors, and a four-preset runtime
theme system.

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
        ├── pages/               # Storefront, browse, cart, checkout, orders, account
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
  passwords. A random in-memory `demoToken` is sent as `x-demo-token` and checked with
  `requireRole('admin')` for theme saves. This is **not** production authentication.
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
- Storefront: http://localhost:5173/ (shop `/shop`, basket `/cart`, checkout `/checkout`, tracking `/track`, profile `/account`)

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

## Customer demo journey

1. **Browse** the pink/white "FASTY Pink" homepage (hero, categories, popular/fresh/special
   offers/recommended sections, banners, footer) or `/shop` with category filters, name search and
   sorting. Open `/products/:slug` for description, unit, stock, price and quantity selection.
2. **Basket** (`/cart`): quantity +/-, remove, subtotal, labelled demo delivery fee, total, empty
   state and localStorage persistence.
3. **Demo checkout** (`/checkout`): fictional name/phone/address, sample Kumasi delivery area,
   delivery or pickup, optional notes, and one of four explicitly simulated Ghanaian payment
   options (`momo_mtn_simulated`, `momo_telecel_simulated`, `card_simulated`,
   `cash_on_delivery_simulated`). No Paystack, credentials or real charge.
4. **Confirmation & tracking**: `/orders/:orderNumber/confirmation` shows the reference, items,
   quantities, total, simulated payment status and current status;
   `/orders/:orderNumber` shows the initial `placed` status plus a future-stage timeline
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
| POST | `/api/v1/auth/demo-login` | `{ "email": "admin.demo@fasty.example" }` → `demoToken` |
| GET | `/api/v1/auth/me` | Requires `x-demo-token` |
| POST | `/api/v1/auth/demo-logout` | Requires `x-demo-token` |
| GET | `/api/v1/theme` | Active theme + all presets |
| PUT | `/api/v1/theme` | Admin only: `{ "themeId": "fresh-green" }` |
| GET | `/api/v1/orders/config` | Demo fee, sample Kumasi areas, simulated payment options |
| POST | `/api/v1/orders` | Create a simulated order (server-authoritative pricing) |
| GET | `/api/v1/orders/:orderNumber` | Retrieve an order by `FST-YYYYMMDD-XXXXXX` |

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

## Current status & next steps

Implemented now: foundation, API, 12-product sample catalogue, customer storefront with category
browse/search/product details, persistent basket, server-authoritative simulated checkout, order
confirmation and basic status tracking, demo role switcher, admin theme preview/save, reusable UI
components, validation, error handling, responsive layout and automated tests.

**Awaiting approval before building:** admin dashboard, warehouse dashboard, and rider dashboard.
Real payments, live GPS tracking, hardware integrations, production deployment and real customer
data are explicitly out of scope.
