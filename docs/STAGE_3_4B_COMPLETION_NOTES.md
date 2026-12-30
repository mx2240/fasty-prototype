# FASTY Stage 3.4B Completion Notes

## Checkout promotion usage semantics

- Checkout atomically increments `usageCount` together with order, reservation, and idempotency
  creation for successful checkout transactions. This is implemented in both data modes and is
  covered by checkout tests in both modes.
- Cancellation approval decrements promotion `usageCount` exactly once. This Stage 3.4C behavior is
  now **implemented** in both data modes inside the approval transaction
  (`server/src/controllers/cancellationController.js`), behind the existing
  `cancellation.status === 'pending'` / `stateVersion` compare-and-swap, so a failed, stale or
  duplicate approval rolls the decrement back. The original 3.4B corrective pass did not implement
  cancellation or decrement behavior; that implementation arrived later with Stage 3.4C.
- Payment failure retains promotion usage under the approved Stage 3.4B semantics: no payment-failure
  path releases or decrements `usageCount`.
- Promotion usage lifecycle integration is **implemented and verified in both data modes** — see the
  status section below for the test results and their provenance.
- `server/scripts/backfillPromotionUsageCount.js` is not automatically run by application startup and
  defaults to a read-only dry run. Its execution history must be verified separately; see
  [promotion usage backfill guidance](promotion-usage-backfill.md) for the explicitly confirmed
  apply procedure.

## Stage 3.4C status: implemented vs verified

### Implemented (code, both memory and MongoDB modes)

- Approval decrement runs inside the cancellation transaction, so a MongoDB abort or a discarded
  memory draft removes the decrement whenever the approval fails.
- Non-negative usage-count invariant: memory floors with `Math.max(0, usageCount - 1)`; MongoDB uses
  a conditional atomic `$inc` guarded by `usageCount > 0` and normalizes legacy null/negative
  counters to zero. Neither mode can drive `usageCount` below zero, including under concurrent
  approvals.
- Promotion lookup fails closed with `400 Unable to decrement promotion usage` when the stored
  reference cannot be resolved. MongoDB only builds an `_id` match for 24-hex references, so legacy
  or foreign references fail closed instead of raising a mongoose cast error.

### Verified (memory mode)

`npm test` in `server/` — **199 passed, 0 failed**, including the new
`promotion usage lifecycle (Stage 3.4C)` suite in `server/test/crossRoleAcceptance.test.js`:

- rejected cancellation leaves `usageCount` unchanged and restores the order's operational state;
- concurrent duplicate approvals decrement `usageCount` exactly once, release inventory exactly once
  and record exactly one approval activity;
- definitive payment failure releases the inventory reservation, marks payment failed, and keeps the
  checkout increment;
- approval floors `usageCount` at zero instead of decrementing below it;
- an unresolvable order promotion reference fails closed with `400` and no partial side effects.

Pre-existing memory coverage retained: checkout increment/idempotent replay/concurrent usage
(`server/test/prepaidCheckout.test.js`, `server/test/crossRoleAcceptance.test.js`), rejected or
failed checkout without an increment, and the original single-approval decrement
(`server/test/crossRoleAcceptance.test.js` → "verifies promotion replay and concurrent usage without
double increment").

### Verified (MongoDB mode — reported execution)

MongoDB integration tests (`npm run test:mongodb` in `server/`) were executed against the approved
dedicated integration database (`fasty_integration_test` / `fasty-integration-test`, reached only
through `MONGODB_TEST_URI`; `MONGODB_URI` is never used as a fallback) and **reported 63 passed,
0 failed across 12 suites**. That includes `server/test/mongodb/promotionLifecycle.test.js`, which
covers the same behaviors as the memory suite plus the ObjectId-reference fail-closed case and the
legacy negative-counter normalization. No staging or production database was contacted.

Evidence provenance: the 63/63 result above is the **reported successful execution** recorded when
the suite was run against the approved integration database. The later read-only pre-publication
audit did **not** rerun these tests: `MONGODB_TEST_URI` was unavailable to it, it connected to no
database, and it only corroborated the suite size statically. The passing MongoDB run was performed
separately, before that audit.

### Conclusion

Stage 3.4C meets its **implementation** criteria in both data modes and its **testing** criteria in
both modes — memory **199 passed / 0 failed**, MongoDB **63 passed / 0 failed (12 suites)** against
the approved dedicated integration database. Based on those results, the Stage 3.4C acceptance
criteria are met.

## Scope boundaries (original 3.4B corrective pass)

- `server/src/config/stateDefinitions.js` was not modified.
- No cancellation, fulfilment, refund, provider, expiry, or frontend implementation was added by that
  corrective pass. The cancellation decrement and its tests described above were added later by the
  Stage 3.4C work.
