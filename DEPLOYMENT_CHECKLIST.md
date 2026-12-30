# FASTY Staging Deployment Checklist

This checklist describes the existing FASTY staging architecture: a **Vercel** frontend, a separate
**Render** backend API, and a dedicated staging MongoDB database. It prepares a fictional
demonstration environment only; it does not create hosting accounts, databases or paid services,
and it makes no claim about the current live state of any dashboard.

> **Verification note:** the values below come from this repository's documentation and source
> files. They have **not** been verified against the live Vercel or Render dashboards. Check every
> setting directly in the hosting dashboards before a staging demonstration. Never write actual
> MongoDB URIs, credentials, tokens or other secret values into this file, any commit, or any
> browser-visible (`VITE_*`) variable.

Staging endpoints:

| Item | Value |
| --- | --- |
| Frontend URL (Vercel) | `https://fasty-staging.vercel.app` |
| Backend URL (Render) | `https://fasty-backend-staging-9qv4.onrender.com` |
| API base | `https://fasty-backend-staging-9qv4.onrender.com/api/v1` |

## 1. MongoDB staging database

- Use a dedicated MongoDB database for FASTY staging (for example a separate Atlas project and
  database). It must be the **staging** database, never the production database.
- Use a dedicated database user with access only to the staging database.
- Restrict network access to the backend host's outbound IP range where the host supports it.
- Keep the connection string in the Render service's secret environment variables.
- Do not place `MONGODB_URI` in Vercel or any `VITE_*` variable.
- Start the API once with `DB_MODE=mongodb`; the existing seed process adds fictional products,
  users, themes and store settings.
- Record the reset procedure for the selected host. For a clean demo reset, use a separate staging
  database or a reviewed database reset operation; do not expose a public reset endpoint.

## 2. Render backend service

The Express API runs as a separate Render web service — not on Vercel. There is no root
`vercel.json` in this repository; `client/vercel.json` configures the frontend only.

Set these values in the Render service's private environment configuration:

```text
NODE_ENV=production
HOST=0.0.0.0
PORT=<provider-assigned-port>
DB_MODE=mongodb
MONGODB_URI=<private-staging-mongodb-connection-string>
CLIENT_ORIGIN=https://fasty-staging.vercel.app
DEMO_AUTH_ENABLED=false
SESSION_TTL_MS=28800000
API_RATE_LIMIT_WINDOW_MS=60000
API_RATE_LIMIT_MAX=600
AUTH_RATE_LIMIT_MAX=100
```

Then confirm **in the Render dashboard** that:

- The service runs the `server/` project and serves the API at `/api/v1`.
- `DB_MODE=mongodb` and `MONGODB_URI` point at the intended staging MongoDB database, not
  production.
- `CLIENT_ORIGIN` is exactly `https://fasty-staging.vercel.app` — the deployed Vercel origin,
  including scheme. `server/src/app.js` allows only the origins listed in `CLIENT_ORIGIN`
  (comma-separated), so any mismatch produces browser CORS errors.
- `GET /api/v1/health` returns `status: ok` and `databaseMode: mongodb`.
- CORS accepts the exact Vercel origin and rejects unrelated origins.
- Logs do not include MongoDB credentials or access keys.

For a controlled walkthrough that needs the built-in fictional profile selector, set:

```text
DEMO_AUTH_ENABLED=true
DEMO_ACCESS_KEY=<provider-secret-value>
```

The frontend prompts the operator for the access key and sends it only to the backend login
endpoint. Do not put this value in `VITE_*` variables. For a broader public staging audience, keep
`DEMO_AUTH_ENABLED=false` and use a real identity provider or an allowlisted operator gateway.

## 3. Vercel frontend service

- Deploy the `client/` project to Vercel as a static site; frontend URL:
  `https://fasty-staging.vercel.app`.
- Build command: `npm run build`.
- Output directory: `dist`.
- `client/vercel.json` rewrites all routes to `/index.html`, keeping `/demo`, `/shop`, `/cart`,
  `/checkout`, `/admin/*`, `/warehouse/*` and `/rider/*` refreshing through the SPA entry point.
- Set `VITE_API_BASE_URL=https://fasty-backend-staging-9qv4.onrender.com/api/v1` in the Vercel
  project's environment settings. This value is read by `client/src/api/client.js`
  (`import.meta.env.VITE_API_BASE_URL`) **at build time**, so set it before building and rebuild
  the frontend after any change — it is baked into the public bundle and is not a secret.
- Do not set MongoDB credentials, demo access keys or backend secrets in Vercel; only public
  `VITE_*` configuration belongs there.
- Verify local product and hero assets load from `/images/...`.
- Confirm **in the Vercel dashboard** that the production deployment was built with the environment
  variable above and points at the Render API base.

## 4. Staging smoke test

Run this short checklist against the deployed staging URLs:

1. **Health:** `GET https://fasty-backend-staging-9qv4.onrender.com/api/v1/health` returns
   `status: ok` and `databaseMode: mongodb`, with no secrets in the response.
2. **Catalogue:** `GET https://fasty-backend-staging-9qv4.onrender.com/api/v1/catalog` returns the
   seeded fictional products, and `https://fasty-staging.vercel.app/shop` renders them.
3. **Customer checkout:** at `https://fasty-staging.vercel.app/checkout`, submit a simulated order
   and confirm the confirmation page shows an `FST-YYYYMMDD-XXXXXX` reference and a simulated
   payment status.
4. **Warehouse:** as the warehouse demo profile, claim that order, pick the items and mark it ready
   for dispatch.
5. **Admin assignment:** as the admin demo profile, open the delivery queue, confirm the handed-over
   order appears there and assign an active rider.
6. **Rider completion:** as the rider demo profile, collect the bags and complete the delivery with
   the delivery PIN.
7. **Customer tracking:** as the customer, look up the order reference at `/track` and confirm the
   fulfilment timeline reaches delivered.

Also re-check the guards: `/admin`, `/warehouse` and `/rider` reject unauthenticated visitors, a
customer token cannot read another customer's order, public order lookup omits the rider delivery
PIN, and rate-limit responses are safe and generic.

## 5. Stop conditions

Do not proceed to a public internet demonstration until:

- `DB_MODE=mongodb` and the staging (not production) `MONGODB_URI` are confirmed in the Render
  dashboard.
- `CLIENT_ORIGIN` is exactly the deployed Vercel origin (`https://fasty-staging.vercel.app`).
- `VITE_API_BASE_URL` was set at build time to the Render API base and the frontend was rebuilt
  with it.
- `DEMO_AUTH_ENABLED` is false or protected by an external access gateway/private access key.
- No secrets appear in browser bundles, Vercel variables, Render logs or committed files.
- A real production authentication and authorization plan exists if this moves beyond a prototype.
