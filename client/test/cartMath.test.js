import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  calculateCartTotals,
  clampQuantity,
  formatGhs,
  getStoredQuantity,
  normalizeStoredCart
} from '../src/utils/cartMath.js';

const catalogue = [
  { id: 'prd-plantain', name: 'Ripe Plantain', priceGhs: 18.5, stock: 42 },
  { id: 'prd-tomatoes', name: 'Fresh Tomatoes', priceGhs: 16, stock: 3 },
  { id: 'prd-empty', name: 'Unavailable', priceGhs: 10, stock: 0 }
];

describe('cart math and storage normalization', () => {
  it('formats Ghana cedis values to two decimals', () => {
    assert.equal(formatGhs(18.5), 'GHS 18.50');
    assert.equal(formatGhs(0), 'GHS 0.00');
  });

  it('clamps invalid quantities to whole numbers within stock and prototype caps', () => {
    assert.equal(clampQuantity(0), 1);
    assert.equal(clampQuantity(-5), 1);
    assert.equal(clampQuantity(2.9, 10), 2);
    assert.equal(clampQuantity(99, 3), 3);
    assert.equal(clampQuantity(99, 50), 20);
  });

  it('normalizes and merges duplicate stored cart entries', () => {
    const normalized = normalizeStoredCart([
      { productId: 'prd-plantain', quantity: 1 },
      { productId: 'prd-plantain', quantity: 2 },
      { productId: '', quantity: 4 },
      { productId: 'prd-tomatoes', quantity: -1 }
    ]);
    assert.deepEqual(normalized, [
      { productId: 'prd-plantain', quantity: 3 },
      { productId: 'prd-tomatoes', quantity: 1 }
    ]);
  });

  it('computes accurate subtotals and delivery totals from authoritative catalogue prices', () => {
    const result = calculateCartTotals(
      [
        { productId: 'prd-plantain', quantity: 2 },
        { productId: 'prd-tomatoes', quantity: 2 }
      ],
      catalogue,
      12
    );
    assert.equal(result.lines.length, 2);
    assert.equal(result.itemCount, 4);
    assert.equal(result.subtotalGhs, 69);
    assert.equal(result.deliveryFeeGhs, 12);
    assert.equal(result.totalGhs, 81);
    assert.equal(result.lines[1].quantity, 2); // clamped to stock of 3? 2 <= 3
    assert.equal(result.lines[1].lineTotalGhs, 32);
  });

  it('clamps quantities to available stock and excludes unavailable products', () => {
    const result = calculateCartTotals(
      [
        { productId: 'prd-tomatoes', quantity: 20 },
        { productId: 'prd-empty', quantity: 1 },
        { productId: 'prd-gone', quantity: 1 }
      ],
      catalogue,
      12
    );
    assert.equal(result.lines.length, 1);
    assert.equal(result.lines[0].quantity, 3);
    assert.equal(result.itemCount, 3);
    assert.equal(result.subtotalGhs, 48);
    assert.equal(result.totalGhs, 60);
    assert.deepEqual(result.missingProductIds.sort(), ['prd-empty', 'prd-gone']);
  });

  it('returns zero totals and no delivery fee for an empty cart', () => {
    const result = calculateCartTotals([], catalogue, 12);
    assert.equal(result.itemCount, 0);
    assert.equal(result.subtotalGhs, 0);
    assert.equal(result.deliveryFeeGhs, 0);
    assert.equal(result.totalGhs, 0);
  });

  it('reads stored quantities by product id', () => {
    const raw = [{ productId: 'prd-plantain', quantity: 4 }];
    assert.equal(getStoredQuantity(raw, 'prd-plantain'), 4);
    assert.equal(getStoredQuantity(raw, 'prd-tomatoes'), 0);
  });
});
