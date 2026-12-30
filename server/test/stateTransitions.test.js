import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  INVENTORY_RESERVATION_STATES,
  INVENTORY_RESERVATION_TRANSITIONS,
  ORDER_LIFECYCLE_STATES,
  PAYMENT_STATES,
  PAYMENT_STATE_TRANSITIONS,
  STATE_TYPES
} from '../src/config/stateDefinitions.js';
import {
  isKnownState,
  validateOrderTransition,
  validateStateTransition
} from '../src/validation/stateTransitions.js';

describe('shared FASTY state definitions', () => {
  it('contains every approved order, payment, and reservation state', () => {
    assert.deepEqual(ORDER_LIFECYCLE_STATES, [
      'created', 'payment_pending', 'payment_failed', 'confirmed', 'processing',
      'ready_dispatch', 'ready_pickup', 'assigned', 'collected', 'out_for_delivery',
      'delivery_failed', 'cancellation_requested', 'delivered', 'cancelled'
    ]);
    assert.equal(PAYMENT_STATES.length, 10);
    assert.equal(INVENTORY_RESERVATION_STATES.length, 8);
    for (const state of ORDER_LIFECYCLE_STATES) {
      assert.equal(typeof state, 'string');
      assert.equal(isKnownState(STATE_TYPES.order, state), true);
    }
    for (const state of PAYMENT_STATES) {
      assert.equal(typeof state, 'string');
      assert.equal(isKnownState(STATE_TYPES.payment, state), true);
    }
    for (const state of INVENTORY_RESERVATION_STATES) {
      assert.equal(typeof state, 'string');
      assert.equal(isKnownState(STATE_TYPES.inventoryReservation, state), true);
    }
  });

  it('accepts representative valid transitions in every domain', () => {
    assert.equal(validateOrderTransition('created', 'payment_pending').code, 'VALID');
    assert.equal(validateOrderTransition('processing', 'ready_dispatch').valid, true);
    assert.equal(validateStateTransition(
      STATE_TYPES.payment, 'verification_pending', 'verified_success'
    ).valid, true);
    assert.equal(validateStateTransition(
      STATE_TYPES.inventoryReservation, 'reserved', 'commit_pending'
    ).valid, true);
  });

  it('rejects prohibited transitions and terminal-state changes', () => {
    assert.equal(validateOrderTransition('created', 'delivered').code, 'INVALID_TRANSITION');
    assert.equal(validateOrderTransition('delivered', 'created').valid, false);
    assert.equal(validateStateTransition(
      STATE_TYPES.payment, 'refunded', 'verified_success'
    ).code, 'INVALID_TRANSITION');
    assert.equal(validateStateTransition(
      STATE_TYPES.inventoryReservation, 'committed', 'released'
    ).valid, false);
    assert.equal(validateStateTransition(
      STATE_TYPES.payment, 'simulated_paid', 'verified_success'
    ).code, 'INVALID_TRANSITION');
    assert.equal(validateStateTransition(
      STATE_TYPES.payment, 'simulated_failed', 'simulated_pending'
    ).code, 'INVALID_TRANSITION');
  });

  it('rejects unknown states and state types predictably', () => {
    assert.equal(validateOrderTransition('not_a_state', 'created').code, 'UNKNOWN_CURRENT_STATE');
    assert.equal(validateOrderTransition('created', 'not_a_state').code, 'UNKNOWN_NEXT_STATE');
    assert.equal(validateStateTransition('unknown', 'created', 'confirmed').code, 'UNKNOWN_STATE_TYPE');
    assert.equal(isKnownState(STATE_TYPES.order, 'not_a_state'), false);
  });

  it('rejects stale expected states and state versions', () => {
    assert.deepEqual(
      validateOrderTransition('created', 'confirmed', { expectedState: 'payment_pending' }),
      {
        valid: false,
        code: 'STALE_EXPECTED_STATE',
        currentState: 'created',
        expectedState: 'payment_pending'
      }
    );
    assert.equal(
      validateOrderTransition('created', 'confirmed', {
        expectedStateVersion: 3,
        currentStateVersion: 2
      }).code,
      'STALE_STATE_VERSION'
    );
  });

  it('accepts existing legacy order statuses as compatibility inputs', () => {
    assert.equal(validateOrderTransition('placed', 'confirmed').valid, true);
    assert.equal(validateOrderTransition('confirmed', 'packing').valid, true);
    assert.equal(validateOrderTransition('packing', 'out_for_delivery').valid, true);
    assert.equal(isKnownState(STATE_TYPES.order, 'placed'), true);
  });

  it('provides transition entries for all payment and reservation states', () => {
    for (const state of PAYMENT_STATES) assert.ok(Array.isArray(PAYMENT_STATE_TRANSITIONS[state]));
    for (const state of INVENTORY_RESERVATION_STATES) {
      assert.ok(Array.isArray(INVENTORY_RESERVATION_TRANSITIONS[state]));
    }
  });
});
