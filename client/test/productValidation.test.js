import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isValidProductImage, validateProductImage } from '../src/utils/productValidation.js';

describe('product image validation', () => {
  it('accepts HTTP(S) URLs and supported embedded images', () => {
    assert.equal(isValidProductImage('https://example.com/product.webp'), true);
    assert.equal(isValidProductImage('http://example.com/product.jpg'), true);
    assert.equal(isValidProductImage('data:image/png;base64,iVBORw0KGgo='), true);
  });

  it('rejects unsafe URLs and failed or incomplete previews', () => {
    assert.equal(isValidProductImage('javascript:alert(1)'), false);
    assert.match(validateProductImage('https://example.com/x.jpg', 'error'), /could not be loaded/);
    assert.match(validateProductImage('https://example.com/x.jpg', 'loading'), /Wait/);
  });
});
