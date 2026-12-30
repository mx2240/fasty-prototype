import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { nextStatusActions, CANCELABLE_STATUSES, ORDER_STATUSES } from '../src/admin/adminUtils.js';

const DELIVERY_TARGETS = ['out_for_delivery', 'delivered'];

describe('admin order workflow actions', () => {
  it('keeps order confirmation and packing progression actions', () => {
    assert.deepEqual(nextStatusActions('placed'), [{ label: 'Confirm order', status: 'confirmed' }]);
    assert.deepEqual(nextStatusActions('confirmed'), [{ label: 'Start packing', status: 'packing' }]);
  });

  it('offers no manual delivery progression for any status', () => {
    for (const status of ORDER_STATUSES) {
      const actions = nextStatusActions(status);
      assert.ok(Array.isArray(actions), `${status} should return an action list`);
      for (const action of actions) {
        assert.ok(
          !DELIVERY_TARGETS.includes(action.status),
          `'${status}' must not offer manual '${action.status}' progression (got '${action.label}')`
        );
      }
    }
    assert.deepEqual(nextStatusActions('packing'), []);
    assert.deepEqual(nextStatusActions('out_for_delivery'), []);
    assert.deepEqual(nextStatusActions('delivered'), []);
    assert.deepEqual(nextStatusActions('cancelled'), []);
  });

  it('offers no action labelled Start delivery or Mark delivered', () => {
    const labels = ORDER_STATUSES
      .flatMap((status) => nextStatusActions(status))
      .map((action) => action.label);
    assert.ok(!labels.includes('Start delivery'));
    assert.ok(!labels.includes('Mark delivered'));
  });

  it('keeps the legitimate cancellation statuses and rider assignment untouched', () => {
    assert.deepEqual(CANCELABLE_STATUSES, ['placed', 'confirmed', 'packing', 'out_for_delivery']);
    assert.deepEqual(ORDER_STATUSES, [
      'placed', 'confirmed', 'packing', 'out_for_delivery', 'delivered', 'cancelled'
    ]);
  });
});
