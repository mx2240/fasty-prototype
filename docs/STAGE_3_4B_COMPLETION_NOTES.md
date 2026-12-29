# FASTY Stage 3.4B Completion Notes

## Checkout promotion usage semantics

- Checkout atomically increments `usageCount` together with order, reservation, and idempotency creation for successful checkout transactions.
- The cancellation approval workflow must decrement promotion `usageCount` exactly once in Stage 3.4C. This corrective pass does not implement cancellation or decrement behavior.
- Payment failure retains promotion usage under the approved Stage 3.4B semantics. The payment-failure workflow must not release or decrement promotion usage in this stage.
- Promotion usage is therefore not fully production-ready until Stage 3.4C implements and tests lifecycle integration.
- `server/scripts/backfillPromotionUsageCount.js` remains separate and unexecuted.

## Scope boundaries

- `server/src/config/stateDefinitions.js` was not modified.
- No cancellation, fulfilment, refund, provider, expiry, or frontend implementation was added by this corrective pass.
