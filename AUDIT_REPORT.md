# FASTY Prototype End-to-End Integration Audit

**Audit date:** 28 December 2026  
**Scope:** current working tree, memory-mode API, React/Vite client, automated tests and production client build.  
**Deployment:** not performed. No deployment claim is made.

## Verification summary

| Area | Result | Evidence / finding |
| --- | --- | --- |
| Customer registration and authentication | **PARTIAL** | Demo profile login and session/role checks work. There is no customer registration, password authentication, recovery, or production identity provider. |
| Product browsing and search | **PASS** | Catalog, category/search filtering, product detail, and client route tests pass. |
| Cart quantity and totals | **PASS** | Client cart math clamps quantities to authoritative stock and server recalculates prices, fees, discounts and totals. |
| Checkout and addresses | **PARTIAL** | Delivery/pickup and sample addresses work. The server checks that a delivery area is non-empty but does not enforce membership in the configured sample-area list. |
| Order persistence | **PASS (memory mode)** / **PARTIAL (MongoDB)** | Orders persist through repository abstractions and integration tests. MongoDB execution was not available in this audit environment. Memory mode resets on server restart by design. |
| Payment success simulation | **PASS** | Non-COD simulated methods create `simulated_paid` orders with `SIM-*` references. No gateway or secret is used. |
| Payment failure simulation | **NOT IMPLEMENTED** | There is no failure state, payment-attempt endpoint, retry flow, or failure test contract. |
| Duplicate payment prevention | **NOT IMPLEMENTED** | There is no payment-capture endpoint or idempotency key. Repeating `POST /orders` is a new order, not a replay-safe payment operation. |
| Reservation timing | **PARTIAL** | Stock is reserved during order creation, before any separate payment result exists. This is coherent for the current immediate simulation, but cannot model failed payment release because payment failure is absent. |
| Warehouse queue and item quantities | **PASS** | Incoming queues, claim, item quantities, picking completion, packing and ready states are covered by API/integration tests. |
| Barcode validation | **PASS** | Barcode lookup and scan-to-expected-product matching reject wrong products and unauthorized access. Camera scanning/hardware integration is intentionally not implemented. |
| Duplicate picking | **PASS** | Picked/issue items cannot be confirmed again; quantities are bounded. |
| Bags, sequences and labels | **PASS** | Multiple bags have unique internal IDs, per-bag sequence/total counts, packed-bag checks and printable labels. |
| Bag QR security | **PASS (memory mode)** / **PARTIAL (MongoDB)** | Each new bag receives a backend-generated 32-byte cryptographically random reference; QR payloads contain only that opaque reference. Per-bag wrong-order, unknown and duplicate verification are rejected. MongoDB unique indexes are defined for bag IDs and QR references. |
| QR delivery authority | **PASS** | Warehouse/rider QR verification alone does not deliver an order; final delivery requires the assigned rider and delivery PIN. |
| Rider availability and claims | **PASS** | Ready, handed-over delivery orders are visible to eligible riders and the claim write is exclusive in memory/MongoDB predicates. |
| Admin assignment/reassignment | **PARTIAL** | Initial assignment works. Reassignment is allowed only for an order in rider `issue` state; active assigned orders cannot be reassigned. |
| Collection and delivery PIN | **PASS** | Assigned-rider checks, exact bag set checks, collection state, PIN verification and final delivered state are covered. |
| Inventory deductions/releases | **PASS for supported paths** | Reservations commit once on successful delivery/pickup and supported cancellation releases reservations. Negative stock and below-reservation adjustments are rejected. |
| Admin reporting/views | **PASS** | Admin, warehouse, rider and customer views read shared order/inventory records; status synchronization is covered. |
| RBAC and privacy | **PASS for demo contract** | Staff routes require roles; customer ownership is enforced; rider/customer PIN visibility is restricted. |
| Production security posture | **PARTIAL** | Helmet, CORS, rate limits and session expiry exist, but demo auth is passwordless and there is no production identity provider, CSRF strategy, persistent session store, secret rotation or account recovery. |

## Workflow connection map

1. The client loads `/catalog` and `/orders/config`; cart state stores product IDs/quantities locally.
2. `POST /orders` resolves product prices and availability on the server, reserves inventory, creates a simulated payment record and persists the order.
3. Warehouse claims the incoming order, scans/picks each item, creates and packs bags, then marks the order ready.
4. Delivery orders require warehouse handover before admin assignment or rider self-claim.
5. The assigned rider verifies the bag set/QR, collects the order, and completes delivery with the customer-visible simulated PIN.
6. Pickup orders bypass riders and use warehouse pickup-PIN verification.
7. Inventory remains reserved until successful delivery/pickup, or is released on supported cancellation finalization.

## Commands executed

```text
npm test
  Backend: 86 passed, 0 failed
  Frontend: 59 passed, 0 failed

npm run build
  Vite production build: succeeded
  Warning: main JavaScript chunk is 528.99 kB after minification
```

The added audit integration tests cover simulated COD status, reservation timing, direct-cancellation release and duplicate-cancellation protection.

## Priority blockers and recommendations

### P0 — before treating this as a real commerce system

1. Replace passwordless demo profile switching with a real identity provider/session model and keep staff authorization server-side.
2. Define payment simulation semantics: explicit success/failure attempts, order payment transitions, retry rules, and idempotency keys. Keep all implementations simulated; do not add a gateway.
3. Add transactional/atomic MongoDB tests for reservation, cancellation, commit and concurrent claim behavior. Memory-mode tests do not prove production database atomicity across all multi-step operations.

### P1 — before expanding the operational demo

1. Keep the per-bag QR migration path under observation: legacy records without bag references retain the old order-level verification fallback, while newly packed bags use distinct references.
2. Define reassignment policy and implement/test reassignment for active assignments if that is a business requirement.
3. Validate `deliveryArea` against `CHECKOUT_CONFIG.sampleDeliveryAreas` server-side, or explicitly retain free-form sample areas.
4. Add idempotency/concurrency coverage around order creation and delivery finalization.

### P2 — quality and maintainability

1. Split the client bundle using route-level dynamic imports or manual chunks.
2. Add browser-level tests for the real customer → warehouse → rider UI journey; current frontend tests are route/component/unit smoke tests and API tests exercise the backend journey.
3. Add MongoDB-backed CI coverage and an explicit migration/index verification step.

## Deliberately not implemented

No real payment processing, GPS tracking, push notifications, camera/barcode hardware integration, or deployment was added or claimed.

## Implemented in this update

- Added customer registration and password login using salted Node.js `scrypt` hashes; hashes are excluded from API responses.
- Added separate customer session tokens (`x-auth-token`) and logout while preserving the existing demo-only profile session (`x-demo-token`).
- Added authenticated `/auth/me`, customer-only `/orders/me`, ownership checks, and customer-scoped payment status/attempt routes. Staff roles remain separated by existing RBAC middleware.
- Added clearly labelled simulated payment attempts with `pending`, `simulated_paid`, and `simulated_failed` states, generated references, backend transition validation, and idempotency keys. No Paystack or real payment integration was added.
- Failed simulated payment releases the reservation once and cancels the order. Existing immediate simulated non-COD order behavior remains unchanged; the new attempt endpoint is used for pending/retry simulation.
- Existing reservation predicates remain atomic in MongoDB (`$expr` available-stock check); memory-mode reservations are synchronous and guarded against negative availability. Cancellation and payment failure release only unreleased reservations.

## Update test results

Backend: 92 passed, 0 failed. Frontend: 59 passed, 0 failed. The added authentication/payment tests cover registration, hashing, invalid credentials, protected routes, failure transitions, release and concurrent requests; the individual-bag QR tests cover distinct references and independent verification.

Vite production build: succeeded (existing 528.99 kB minified main-chunk warning remains).

## Remaining limitations and security considerations

- Sessions and idempotency records are in memory in prototype mode and are lost on restart; production requires a persistent, secure session/idempotency store and MongoDB transaction strategy for multi-document workflows.
- This is simulated payment only. Payment outcomes are caller-selected for demonstration and must never be treated as evidence of real settlement.
- HTTPS, secure cookie/CSRF policy, password reset, MFA, email verification, account lockout and secret rotation remain deployment responsibilities.
- Existing guest/demo order creation and passwordless demo role switching remain intentionally available only for prototype/demo access and must be disabled or separately gated in production.

## Individual delivery-bag QR update

- Backend changes: `Order` now stores `qrReference`, sequence/total count and warehouse/rider verification metadata on each bag. New bag QR references are generated in `warehouseRepository` with Node `randomBytes(32)`, checked for uniqueness, and never derived from customer/order data.
- Warehouse endpoints unchanged in URL but changed in semantics: `POST /warehouse/orders/:orderNumber/bags` returns the bag QR; `POST /warehouse/qr/verify` resolves and verifies one bag at a time.
- Rider endpoint `POST /rider/deliveries/:orderNumber/verify-qr` now verifies one assigned bag at a time. Collection retains the existing exact bag-ID contract for legacy callers; when the QR collection field is used, all newly identified bags must be individually verified before collection.
- Label previews now select `bag.qrReference`, with the old order QR retained only as a fallback for legacy records.
- Backward compatibility: records with only `warehouse.qrReference` continue to verify through the legacy fallback; they are not copied to every bag.
- Tests: backend 92 passed and frontend 59 passed after adding multi-bag distinct-reference, independent-verification coverage. The production client build succeeds. MongoDB-backed persistence/concurrency tests were not performed because this environment was running memory mode and no MongoDB service was available.
