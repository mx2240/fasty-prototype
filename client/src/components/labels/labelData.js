export function productLabelData(product) {
  return {
    name: product?.name || 'Not recorded',
    barcode: product?.barcode || '',
    unit: product?.unit || 'Not recorded',
    priceGhs: Number(product?.priceGhs || 0),
    weight: product?.weight || product?.quantity || '',
    batchNumber: product?.batchNumber || product?.batch || '',
    expiryDate: product?.expiryDate || product?.bestBefore || '',
    storageInformation: product?.storageInformation || product?.storage || ''
  };
}

export function deliveryBagLabelData(order, bag) {
  const bags = order?.warehouse?.bags || [];
  return {
    orderNumber: order?.orderNumber || 'Not recorded',
    bagId: bag?.bagId || 'Not recorded',
    sequence: bag?.sequence || 1,
    totalBags: bag?.totalBags || bags.length || 1,
    qrReference: bag?.qrReference || order?.warehouse?.qrReference || '',
    status: order?.warehouse?.stage || order?.status || 'Not recorded'
  };
}
