# FASTY Controlled Staging Deployment Checklist

This checklist is provider-neutral. It prepares a fictional demonstration environment only; it
does not create hosting accounts, databases or paid services.

## 1. MongoDB Atlas

- Create a separate Atlas project and database for FASTY staging.
- Use a dedicated database user with access only to the staging database.
- Restrict network access to the backend host's outbound IP range where the host supports it.
- Keep the connection string in the backend host's secret environment variables.
- Do not place `MONGODB_URI` in Vercel or any `VITE_*` variable.
- Start the API once with `DB_MODE=mongodb`; the existing seed process adds fictional products,
  users, themes and store settings.
- Record the reset procedure for the selected host. For a clean demo reset, use a separate staging
  database or a reviewed database reset operation; do not expose a public reset endpoint.

## 2. Vercel server service

Set these values in the Vercel server service's private environment configuration:

```text
NODE_ENV=production
HOST=0.0.0.0
PORT=<provider-assigned-port-or-4000>
DB_MODE=mongodb
MONGODB_URI=<private-atlas-connection-string>
CLIENT_ORIGIN=https://<your-vercel-domain>
DEMO_AUTH_ENABLED=false
SESSION_TTL_MS=28800000
API_RATE_LIMIT_WINDOW_MS=60000
API_RATE_LIMIT_MAX=600
AUTH_RATE_LIMIT_MAX=100
```

The root `vercel.json` uses `server/api/index.js` as the function entrypoint. Confirm:

- `GET /api/v1/health` returns `status: ok` and `databaseMode: mongodb`.
- CORS accepts the exact Vercel origin and rejects unrelated origins.
- Vercel provides HTTPS; the API health path is `/api/v1/health`.
- Logs do not include MongoDB credentials or access keys.

For a controlled walkthrough that needs the built-in fictional profile selector, set:

```text
DEMO_AUTH_ENABLED=true
DEMO_ACCESS_KEY=<provider-secret-value>
```

The frontend prompts the operator for the access key and sends it only to the backend login
endpoint. Do not put this value in `VITE_*` variables. For a broader public staging audience, keep
`DEMO_AUTH_ENABLED=false` and use a real identity provider or an allowlisted operator gateway.

## 3. Vercel client service

- Use the root `vercel.json` `client` service.
- Build command: `npm run build`.
- Output directory: `dist`.
- Set `VITE_API_BASE_URL=https://<your-api-domain>/api/v1`.
- Do not set MongoDB credentials, demo access keys or backend secrets in Vercel.
- The root catch-all rewrite keeps `/demo`, `/shop`, `/admin/*`, `/warehouse/*` and `/rider/*`
  refreshing through the SPA entry point.
- Verify local product and hero assets load from `/images/...`.

## 4. Post-deployment smoke test

1. Open `/` and confirm the public landing page loads.
2. Open `/demo`, `/shop`, `/cart` and `/checkout`.
3. Confirm a customer order can be created with the intended staging access model.
4. Confirm `/admin`, `/warehouse` and `/rider` reject unauthenticated visitors.
5. Confirm a customer token cannot access another customer's order.
6. Confirm public order lookup does not return a rider delivery PIN.
7. Confirm a staff workflow still reaches the existing API health and operational endpoints.
8. Confirm rate-limit responses are safe and generic.

## 5. Stop conditions

Do not proceed to a public internet demonstration until:

- `DB_MODE=mongodb` is confirmed.
- `CLIENT_ORIGIN` is the exact deployed frontend origin.
- `DEMO_AUTH_ENABLED` is false or protected by an external access gateway/private access key.
- No secrets appear in browser bundles, Vercel variables or committed files.
- A real production authentication and authorization plan exists if this moves beyond a prototype.
