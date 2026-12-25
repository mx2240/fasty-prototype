import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createRequestGate } from '../src/hooks/useApi.js';

describe('order synchronization safeguards', () => {
  it('prevents overlapping polling requests and allows the next request after completion', () => {
    const gate = createRequestGate();

    assert.equal(gate.start(), true);
    assert.equal(gate.start(), false);
    gate.finish();
    assert.equal(gate.start(), true);
  });

});
