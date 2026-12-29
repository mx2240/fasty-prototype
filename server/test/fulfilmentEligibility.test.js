import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isFulfilmentEligible, isTerminalFulfilmentOrder } from '../src/utils/fulfilmentEligibility.js';

describe('canonical fulfilment eligibility', () => {
  it('rejects prepaid pending, failed, cancelled and pending-cancellation orders', () => {
    const states = [
      { status: 'payment_pending', payment: { status: 'simulated_pending' } },
      { status: 'payment_failed', payment: { status: 'simulated_failed' } },
      { status: 'cancelled', payment: { status: 'simulated_paid' } },
      { status: 'cancellation_requested', payment: { status: 'simulated_paid' }, cancellation: { status: 'pending' } }
    ];
    for (const order of states) assert.equal(isFulfilmentEligible(order), false);
  });

  it('accepts paid prepaid, COD and already-paid legacy compatibility orders', () => {
    assert.equal(isFulfilmentEligible({
      status: 'confirmed', payment: { status: 'simulated_paid', currentAttemptId: 'payatt-1' }, inventoryReservation: { state: 'reserved' }
    }), true);
    assert.equal(isFulfilmentEligible({ status: 'placed', payment: { status: 'cod_collected' } }), true);
    assert.equal(isFulfilmentEligible({ status: 'confirmed', payment: { status: 'simulated_paid' } }), true);
  });

  it('identifies terminal fulfilment states and timestamps', () => {
    assert.equal(isTerminalFulfilmentOrder({ status: 'delivered' }), true);
    assert.equal(isTerminalFulfilmentOrder({ warehouse: { stage: 'collected' } }), true);
    assert.equal(isTerminalFulfilmentOrder({ inventoryCommittedAt: new Date() }), true);
    assert.equal(isTerminalFulfilmentOrder({ status: 'confirmed' }), false);
  });
});
