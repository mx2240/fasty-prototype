import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode/lib/browser.js';
import { deliveryBagLabelData, productLabelData } from './labelData.js';

function OptionalValue({ label, value }) {
  return <div className="label-row"><span>{label}</span><strong className={!value ? 'label-missing' : ''}>{value || MISSING}</strong></div>;
}

function BarcodeGraphic({ value }) {
  const bars = useMemo(() => {
    if (!value) return [];
    return value.split('').flatMap((digit, index) => {
      const pattern = Number(digit).toString(2).padStart(4, '0');
      return [...pattern].map((bit, bitIndex) => ({
        key: `${index}-${bitIndex}`,
        wide: bit === '1'
      }));
    });
  }, [value]);
  if (!value) return <div className="label-missing label-barcode-empty">Barcode not assigned</div>;
  return (
    <div className="label-barcode" aria-label={`Product barcode ${value}`} data-barcode={value}>
      <div className="label-bars">{bars.map((bar) => <i key={bar.key} className={bar.wide ? 'wide' : ''} />)}</div>
      <div className="label-barcode-number">{value}</div>
    </div>
  );
}

function QrGraphic({ reference }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let active = true;
    setSrc('');
    if (reference) {
      QRCode.toDataURL(`FASTY-BAG:${reference}`, { width: 280, margin: 2 })
        .then((value) => { if (active) setSrc(value); });
    }
    return () => { active = false; };
  }, [reference]);
  if (!reference) return <div className="label-missing label-qr-empty">Secure QR not available</div>;
  return src
    ? <img className="label-qr" src={src} alt="FASTY secure delivery-bag QR code" />
    : <div className="label-qr label-qr-loading" aria-label="Generating secure QR code" />;
}

export function ProductLabelPreview({ product }) {
  const data = productLabelData(product);
  return (
    <div className="label-preview product-label" data-testid="product-label">
      <div className="label-header"><b>FASTY</b><span>PRODUCT LABEL</span></div>
      <h2>{data.name}</h2>
      <div className="label-price">GHS {data.priceGhs.toFixed(2)}</div>
      <BarcodeGraphic value={data.barcode} />
      <OptionalValue label="Weight / quantity" value={data.weight || data.unit} />
      <OptionalValue label="Batch number" value={data.batchNumber} />
      <OptionalValue label="Expiry / best before" value={data.expiryDate} />
      <OptionalValue label="Storage" value={data.storageInformation} />
    </div>
  );
}

export function DeliveryBagLabelPreview({ order, bag }) {
  const data = deliveryBagLabelData(order, bag);
  return (
    <div className="label-preview bag-label" data-testid="delivery-bag-label">
      <div className="label-header"><b>FASTY</b><span>DELIVERY BAG</span></div>
      <div className="bag-label-order">{data.orderNumber}</div>
      <div className="bag-label-sequence">Bag {data.sequence} of {data.totalBags}</div>
      <div className="bag-label-content">
        <QrGraphic reference={data.qrReference} />
        <div>
          <OptionalValue label="Order reference" value={data.orderNumber} />
          <OptionalValue label="Bag ID" value={data.bagId} />
          <OptionalValue label="Packing status" value={data.status} />
        </div>
      </div>
      <p className="label-note">Scan the secure QR to verify this bag belongs to the order.</p>
    </div>
  );
}
