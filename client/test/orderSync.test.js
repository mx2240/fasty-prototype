import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequestGate } from '../src/hooks/useApi.js';

describe('order synchronization safeguards', () => {
  it('prevents overlapping polling requests and allows the next request after completion', () => {
    const gate = createRequestGate();

    assert.equal(gate.start(), true);
    assert.equal(gate.start(), false);
    gate.finish();
    assert.equal(gate.start(), true);
  });

  it('uses the shared quiet polling hook for warehouse and rider pages', () => {
    const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
    for (const page of ['warehouse/WarehousePages.jsx', 'rider/RiderPages.jsx']) {
      const source = readFileSync(join(root, page), 'utf8');
      assert.match(source, /useApi/);
      assert.match(source, /pollInterval:\s*5000/);
      assert.doesNotMatch(source, /setInterval/);
    }
  });

  it('keeps customer PIN tracking on shared quiet polling and gates rider verification by delivery state', () => {
    const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
    const tracking = readFileSync(join(root, 'pages/OrderTrackingPage.jsx'), 'utf8');
    const rider = readFileSync(join(root, 'rider/RiderPages.jsx'), 'utf8');
    assert.match(tracking, /useApi/);
    assert.match(tracking, /pollInterval:\s*5000/);
    assert.match(tracking, /order\.rider\?\.deliveryPin/);
    assert.match(tracking, /order\.warehouse\?\.pickupPin/);
    assert.match(tracking, /order\.warehouse\?\.stage === 'ready_pickup'/);
    assert.match(rider, /order\.status === 'out_for_delivery' && order\.rider\.status === 'collected'/);
    assert.match(rider, /completeRiderDelivery\(orderNumber, pin, demoToken\)/);
  });

  it('only shows the warehouse pickup PIN input for a ready pickup order', () => {
    const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
    const warehouse = readFileSync(join(root, 'warehouse/WarehousePages.jsx'), 'utf8');
    assert.match(warehouse, /order\.fulfilmentMethod === 'pickup' && order\.warehouse\.stage === 'ready_pickup'/);
    assert.match(warehouse, /completeWarehousePickup\(orderNumber, verification, demoToken\)/);
    assert.doesNotMatch(warehouse, /pickupPin/);
  });
});
