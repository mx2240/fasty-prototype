import {
  INVENTORY_RESERVATION_STATES,
  INVENTORY_RESERVATION_TRANSITIONS,
  LEGACY_ORDER_STATUS_ALIASES,
  ORDER_LIFECYCLE_STATES,
  ORDER_LIFECYCLE_TRANSITIONS,
  PAYMENT_STATES,
  PAYMENT_STATE_TRANSITIONS,
  STATE_TYPES
} from '../config/stateDefinitions.js';

const definitions = {
  [STATE_TYPES.order]: {
    states: ORDER_LIFECYCLE_STATES,
    transitions: ORDER_LIFECYCLE_TRANSITIONS,
    aliases: LEGACY_ORDER_STATUS_ALIASES
  },
  [STATE_TYPES.payment]: {
    states: PAYMENT_STATES,
    transitions: PAYMENT_STATE_TRANSITIONS,
    aliases: {}
  },
  [STATE_TYPES.inventoryReservation]: {
    states: INVENTORY_RESERVATION_STATES,
    transitions: INVENTORY_RESERVATION_TRANSITIONS,
    aliases: {}
  }
};

const legacyOrderTransitions = {
  placed: ['confirmed', 'cancelled'],
  confirmed: ['packing', 'cancelled'],
  packing: ['out_for_delivery', 'cancelled'],
  out_for_delivery: ['delivered', 'cancelled']
};

const result = (valid, code, details = {}) => ({ valid, code, ...details });

/**
 * Pure validation for one state transition. No persistence, side effects, or
 * controller integration are performed here.
 */
export function validateStateTransition(stateType, currentState, nextState, options = {}) {
  const definition = definitions[stateType];
  if (!definition) return result(false, 'UNKNOWN_STATE_TYPE', { stateType });

  const currentKnown = definition.states.includes(currentState)
    || Object.hasOwn(definition.aliases, currentState);
  const nextKnown = definition.states.includes(nextState)
    || Object.hasOwn(definition.aliases, nextState);

  if (!currentKnown) return result(false, 'UNKNOWN_CURRENT_STATE', { currentState, nextState });
  if (!nextKnown) return result(false, 'UNKNOWN_NEXT_STATE', { currentState, nextState });

  if (options.expectedState !== undefined && options.expectedState !== currentState) {
    return result(false, 'STALE_EXPECTED_STATE', {
      currentState,
      expectedState: options.expectedState
    });
  }

  if (
    options.expectedStateVersion !== undefined
    && options.currentStateVersion !== options.expectedStateVersion
  ) {
    return result(false, 'STALE_STATE_VERSION', {
      currentStateVersion: options.currentStateVersion,
      expectedStateVersion: options.expectedStateVersion
    });
  }

  const canonicalCurrent = definition.aliases[currentState] || currentState;
  const canonicalNext = definition.aliases[nextState] || nextState;
  const allowed = (
    stateType === STATE_TYPES.order
    && (Object.hasOwn(legacyOrderTransitions, currentState)
      || Object.hasOwn(legacyOrderTransitions, nextState))
  )
    ? legacyOrderTransitions[currentState] || definition.transitions[canonicalCurrent] || []
    : definition.transitions[canonicalCurrent] || [];

  if (!allowed.includes(nextState) && !allowed.includes(canonicalNext)) {
    return result(false, 'INVALID_TRANSITION', {
      currentState,
      nextState,
      canonicalCurrent,
      canonicalNext
    });
  }

  return result(true, 'VALID', {
    currentState,
    nextState,
    canonicalCurrent,
    canonicalNext
  });
}

export function validateOrderTransition(currentState, nextState, options = {}) {
  return validateStateTransition(STATE_TYPES.order, currentState, nextState, options);
}

export function isKnownState(stateType, state) {
  const definition = definitions[stateType];
  return Boolean(
    definition
    && (definition.states.includes(state) || Object.hasOwn(definition.aliases, state))
  );
}
