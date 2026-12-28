import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deliveryBagLabelData, productLabelData } from '../src/components/labels/labelData.js';

describe('printable label data', () => {
  it('uses the authoritative product barcode and price without inventing optional fields', () => {
    const data = productLabelData({
      name: 'Long Grain Rice',
      barcode: '890123456789',
      unit: '5 kg',
      priceGhs: 78
    });
    assert.equal(data.barcode, '890123456789');
    assert.equal(data.priceGhs, 78);
    assert.equal(data.unit, '5 kg');
    assert.equal(data.batchNumber, '');
    assert.equal(data.expiryDate, '');
    assert.equal(data.storageInformation, '');
  });

  it('keeps the same secure QR reference while identifying each bag in an order', () => {
    const order = {
      orderNumber: 'FST-20261228-ABC123',
      status: 'packing',
      warehouse: {
        stage: 'packing',
        qrReference: 'secure-reference',
        bags: [
          { bagId: 'BAG-01', sequence: 1 },
          { bagId: 'BAG-02', sequence: 2 }
        ]
      }
    };
    const first = deliveryBagLabelData(order, order.warehouse.bags[0]);
    const second = deliveryBagLabelData(order, order.warehouse.bags[1]);
    assert.equal(first.qrReference, 'secure-reference');
    assert.equal(second.qrReference, 'secure-reference');
    assert.equal(first.sequence, 1);
    assert.equal(second.sequence, 2);
    assert.equal(first.totalBags, 2);
    assert.equal(second.totalBags, 2);
    assert.notEqual(first.bagId, second.bagId);
  });
});
