import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const warehouse = fs.readFileSync(new URL('../src/warehouse/WarehousePages.jsx', import.meta.url), 'utf8');
const rider = fs.readFileSync(new URL('../src/rider/RiderPages.jsx', import.meta.url), 'utf8');
const endpoints = fs.readFileSync(new URL('../src/api/endpoints.js', import.meta.url), 'utf8');

test('warehouse QR verification keeps the form interaction wired and visible', () => {
  assert.match(warehouse, /onSubmit=\{verifyQr\}/);
  assert.match(warehouse, /<Button type="submit"/);
  assert.match(warehouse, /const reference = qrReference\.trim\(\)/);
  assert.match(warehouse, /Enter the 43-character secure QR reference/);
  assert.match(warehouse, /await api\.verifyWarehouseQr\(reference, orderNumber, demoToken\)/);
  assert.match(warehouse, /Verifying…/);
  assert.match(warehouse, /notify\(message, 'error'\)/);
  assert.match(warehouse, /setQrReference\(''\)/);
});

test('rider QR verification keeps the form interaction wired and visible', () => {
  assert.match(rider, /onSubmit=\{verifyQr\}/);
  assert.match(rider, /<Button type="submit"/);
  assert.match(rider, /const reference = qrReference\.trim\(\)/);
  assert.match(rider, /Enter the 43-character secure QR reference/);
  assert.match(rider, /await api\.verifyRiderQr\(orderNumber, reference, demoToken\)/);
  assert.match(rider, /Verifying…/);
  assert.match(rider, /notify\(message, 'error'\)/);
  assert.match(rider, /setQrReference\(''\)/);
});

test('QR endpoint helpers send secure references and authentication tokens', () => {
  assert.match(endpoints, /warehouse\('\/qr\/verify', \{ method: 'POST', body: \{ reference, orderNumber \} \}, token\)/);
  assert.match(endpoints, /rider\(`\/deliveries\/\$\{encodeURIComponent\(orderNumber\)\}\/verify-qr`, \{ method: 'POST', body: \{ reference \} \}, token\)/);
});
