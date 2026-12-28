import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { barcodeFromSeed, isValidBarcode } from '../src/utils/barcode.js';

describe('product barcode generation', () => {
  it('generates valid unique customer-facing numeric codes', () => {
    const used = new Set();
    const codes = Array.from({ length: 100 }, (_, index) => {
      const code = barcodeFromSeed(`product-${index}`, used);
      used.add(code);
      return code;
    });
    assert.equal(new Set(codes).size, codes.length);
    assert.ok(codes.every(isValidBarcode));
    assert.ok(codes.every((code) => !code.includes('-')));
  });
});
