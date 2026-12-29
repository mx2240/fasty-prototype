import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Order } from '../src/models/Order.js';

const indexes = new Map(Order.schema.indexes().map(([key, options]) => [options.name, { key, options }]));

function assertNonEmptyStringFilter(indexName, path) {
  const definition = indexes.get(indexName);
  assert.ok(definition, `${indexName} must be declared`);
  assert.deepEqual(definition.key, { [path]: 1 });
  assert.equal(definition.options.unique, true);
  assert.deepEqual(definition.options.partialFilterExpression, {
    [path]: { $type: 'string', $gt: '' }
  });
}

describe('Order unique delivery indexes', () => {
  it('indexes valid non-empty string bag IDs and excludes empty or missing IDs', () => {
    assertNonEmptyStringFilter('unique_delivery_bag_id', 'warehouse.bags.bagId');

    const included = (value) => typeof value === 'string' && value > '';
    assert.equal(included('BAG-ORDER-01'), true);
    assert.equal(included(''), false);
    assert.equal(included(undefined), false);
    assert.equal(included(null), false);
  });

  it('keeps valid bag IDs unique', () => {
    const definition = indexes.get('unique_delivery_bag_id');
    assert.equal(definition.options.unique, true);
    assert.equal(definition.options.name, 'unique_delivery_bag_id');
    assert.deepEqual(definition.key, { 'warehouse.bags.bagId': 1 });
  });

  it('uses the same supported non-empty string predicate for bag QR references', () => {
    assertNonEmptyStringFilter(
      'unique_delivery_bag_qr_reference',
      'warehouse.bags.qrReference'
    );
  });
});
