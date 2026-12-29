import { useState } from 'react';
import { useEffect } from 'react';
// Use the browser build explicitly. The package root also exposes a Node PNG
// renderer, which is not compatible with the prototype's browser/SSR test harness.
import QRCode from 'qrcode/lib/browser.js';
import { Link, useNavigate, useParams } from 'react-router-dom';
import * as api from '../api/endpoints.js';
import { useApi } from '../hooks/useApi.js';
import { useTheme } from '../theme/ThemeProvider.jsx';
import { Badge } from '../components/ui/Badge.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card } from '../components/ui/Card.jsx';
import { Alert } from '../components/ui/Alert.jsx';
import { Spinner } from '../components/ui/Spinner.jsx';
import { DeliveryBagLabelPreview } from '../components/labels/LabelPreview.jsx';
import { useToast } from '../context/ToastContext.jsx';

const money = (value) => `GHS ${Number(value || 0).toFixed(2)}`;
const stageName = (value) => String(value || '').replaceAll('_', ' ');
function useLoad(loader, deps) {
  const result = useApi(loader, deps, { pollInterval: 5000 });
  return {
    data: result.data,
    error: result.error || '',
    loading: result.isLoading,
    reload: result.reload
  };
}
function PageTitle({ title, description }) { return <div><h1 className="text-3xl font-extrabold tracking-tight text-ink">{title}</h1><p className="mt-1.5 text-sm text-ink-muted">{description}</p></div>; }
function ErrorState({ error }) { return error ? <Alert tone="error" title="Could not load warehouse data">{error}</Alert> : null; }
function QrDisplay({ reference, title = 'Delivery-bag QR' }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let active = true;
    if (reference) QRCode.toDataURL(`FASTY-BAG:${reference}`, { width: 280, margin: 2 })
      .then((value) => { if (active) setSrc(value); });
    return () => { active = false; };
  }, [reference]);
  if (!reference) return null;
   return <div className="flex flex-col items-center rounded-xl border border-surface-border bg-white p-4"><p className="mb-3 text-sm font-extrabold text-ink">{title}</p>{src ? <img className="h-64 w-64" src={src} alt={`${title} secure QR code`} /> : <div className="h-64 w-64 animate-pulse bg-surface-alt" />}{<p className="mt-3 break-all text-center font-mono text-xs text-ink-muted">{reference}</p>}<p className="mt-2 text-center text-xs text-ink-muted">Contains only a secure reference; no customer or payment information.</p></div>;
}
function OrderTable({ orders }) { return <div className="overflow-x-auto rounded-2xl border border-surface-border bg-surface-card"><table className="w-full text-left text-sm"><thead className="bg-surface-alt text-xs uppercase tracking-wide text-ink-muted"><tr>{['Order', 'Customer', 'Items', 'Fulfilment', 'Payment', 'Stage', ''].map((label) => <th className="px-4 py-3" key={label}>{label}</th>)}</tr></thead><tbody>{orders.map((order) => <tr className="border-t border-surface-border" key={order.orderNumber}><td className="px-4 py-3 font-bold"><Link className="text-brand" to={`/warehouse/orders/${order.orderNumber}`}>{order.orderNumber}</Link><p className="text-xs font-normal text-ink-muted">{new Date(order.createdAt).toLocaleString()}</p></td><td className="px-4 py-3">{order.customerName}</td><td className="px-4 py-3">{order.items?.length || 0} lines / {order.items?.reduce((sum, item) => sum + item.quantity, 0) || 0} units</td><td className="px-4 py-3 capitalize">{order.fulfilmentMethod}</td><td className="px-4 py-3">{order.payment?.status || 'simulated'}</td><td className="px-4 py-3"><Badge tone="brand">{stageName(order.warehouse?.stage)}</Badge></td><td className="px-4 py-3"><Link className="font-bold text-brand" to={`/warehouse/orders/${order.orderNumber}`}>Open</Link></td></tr>)}</tbody></table></div>; }

export function WarehouseOverviewPage() {
  const { demoToken } = useTheme();
  const result = useLoad(() => api.getWarehouseOverview(demoToken), [demoToken]);
  if (result.loading) return <Spinner label="Loading warehouse overview" />;
  return <div className="space-y-6"><PageTitle title="Warehouse overview" description="Shared order and inventory queues for the FASTY prototype." /><ErrorState error={result.error} />{result.data && <><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{[['Incoming orders', result.data.counts.incoming, '/warehouse/incoming'], ['Picking', result.data.counts.picking, '/warehouse/picking'], ['Packing', result.data.counts.packing, '/warehouse/packing'], ['Ready for dispatch', result.data.counts.readyDispatch, '/warehouse/dispatch'], ['Customer pickup', result.data.counts.readyPickup, '/warehouse/pickup'], ['Low-stock products', result.data.counts.lowStock, '/warehouse/inventory']].map(([label, value, to]) => <Link to={to} key={label}><Card className="p-5 transition-shadow hover:shadow-card"><p className="text-sm text-ink-muted">{label}</p><p className="mt-2 text-3xl font-extrabold">{value}</p></Card></Link>)}</div><Card className="p-5"><h2 className="mb-4 text-lg font-extrabold">Incoming operational queue</h2>{result.data.incoming.length ? <OrderTable orders={result.data.incoming} /> : <p className="text-sm text-ink-muted">No incoming orders are waiting.</p>}</Card><Card className="p-5"><h2 className="mb-4 text-lg font-extrabold">Recent activity</h2>{result.data.recentActivity.length ? result.data.recentActivity.map((item) => <div className="border-t border-surface-border py-3 text-sm" key={item.id || item._id}><b>{item.message}</b><span className="ml-2 text-ink-muted">{item.userName} · {new Date(item.createdAt).toLocaleString()}</span></div>) : <p className="text-sm text-ink-muted">No warehouse activity recorded yet.</p>}</Card></>}</div>;
}

export function WarehouseOrdersPage({ queue, title }) {
  const { demoToken } = useTheme();
  const result = useLoad(() => api.listWarehouseOrders({ queue }, demoToken), [queue, demoToken]);
  if (result.loading) return <Spinner label="Loading orders" />;
  return <div className="space-y-6"><PageTitle title={title} description="Orders use the shared FASTY order records and simulated payment status." /><ErrorState error={result.error} />{result.data?.length ? <OrderTable orders={result.data} /> : <Card className="p-8 text-center text-sm text-ink-muted">No orders in this queue.</Card>}</div>;
}

export function WarehouseOrderDetailPage() {
  const { orderNumber } = useParams();
  const { demoToken } = useTheme();
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState(false);
  const [verification, setVerification] = useState('');
  const [qrReference, setQrReference] = useState('');
  const [qrMessage, setQrMessage] = useState('');
  const [qrTone, setQrTone] = useState('neutral');
  const { notify } = useToast();
  const result = useLoad(() => api.getWarehouseOrder(orderNumber, demoToken), [orderNumber, demoToken]);
  const act = async (callback) => { setBusy(true); setActionError(''); try { await callback(); await result.reload(); } catch (error) { setActionError(error.message); } finally { setBusy(false); } };
  if (result.loading) return <Spinner label="Loading order" />;
  if (result.error || !result.data) return <ErrorState error={result.error || 'Order not found'} />;
  const order = result.data;
  const bags = order.warehouse.bags || [];
  const hasBagReferences = bags.some((bag) => bag.qrReference);
  const verifyQr = async (event) => {
    event.preventDefault();
    const reference = qrReference.trim();
    if (!reference) {
      setQrTone('error');
      setQrMessage('Enter the 43-character secure QR reference.');
      return;
    }
    if (busy) return;
    setBusy(true);
    setQrMessage('');
    try {
      await api.verifyWarehouseQr(reference, orderNumber, demoToken);
      setQrTone('success');
      setQrMessage('Valid QR: this code belongs to this order and is now verified.');
      notify('Bag QR verified successfully.', 'success');
      setQrReference('');
      await result.reload();
    } catch (error) {
      const message = error?.message || 'QR verification failed. Please try again.';
      setQrTone('error');
      setQrMessage(message);
      notify(message, 'error');
    } finally {
      setBusy(false);
    }
  };
  return <div className="space-y-6"><Link className="text-sm font-bold text-brand" to="/warehouse">← Warehouse overview</Link><div className="flex flex-wrap items-end justify-between gap-3"><PageTitle title={order.orderNumber} description={`${order.customerName} · ${order.customerPhone} · ${order.fulfilmentMethod}`} /><Badge tone="brand">{stageName(order.warehouse.stage)}</Badge></div>{actionError && <Alert tone="error" title="Warehouse action failed">{actionError}</Alert>}{(bags.length || order.warehouse.qrReference) && <div className="space-y-4"><div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{bags.map((bag) => <div key={bag.bagId} className="space-y-3"><p className="font-extrabold text-ink">{bag.bagId} · bag {bag.sequence} of {bag.totalBags || bags.length}</p>{bag.qrReference ? <QrDisplay reference={bag.qrReference} title={`${bag.bagId} QR`} /> : <Card className="p-4 text-sm text-ink-muted">No individual QR reference has been migrated for this bag.</Card>}<Card className="p-4">{bag.warehouseQrVerifiedAt ? <p className="text-sm font-bold text-emerald-700">Verified {new Date(bag.warehouseQrVerifiedAt).toLocaleString()}.</p> : <p className="text-sm text-ink-muted">Not verified yet.</p>}</Card></div>)}</div>{!hasBagReferences && order.warehouse.qrReference && <Card className="p-4 text-sm text-ink-muted">Legacy compatibility: this order uses its order-level QR reference. It is not proof that individual bags are verified.</Card>}<Card className="p-6"><h2 className="text-lg font-extrabold">Verify delivery-bag QR</h2><p className="mt-1 text-sm text-ink-muted">Enter the 43-character secure reference printed below the QR or from a scanner. Camera scanning is not enabled in this prototype.</p><form className="mt-4 flex flex-col gap-2 sm:flex-row" onSubmit={verifyQr}><input aria-label="QR reference" value={qrReference} onChange={(event) => setQrReference(event.target.value)} placeholder="43-character secure reference" className="flex-1 rounded-lg border border-surface-border px-3 py-2 font-mono" /><Button type="submit" disabled={busy}>{busy ? 'Verifying…' : 'Verify QR'}</Button></form>{qrMessage && <p role="status" className={`mt-3 text-sm font-bold ${qrTone === 'success' ? 'text-emerald-700' : 'text-rose-700'}`}>{qrMessage}</p>}</Card></div>}<Card className="p-6"><div className="flex flex-wrap gap-3">{order.warehouse.stage === 'new' && <Button disabled={busy} onClick={() => act(() => api.claimWarehouseOrder(orderNumber, demoToken))}>Claim order and start picking</Button>}{order.warehouse.stage === 'picking' && <Button disabled={busy} onClick={() => act(() => api.finishWarehousePicking(orderNumber, demoToken))}>Finish picking</Button>}{order.warehouse.stage === 'picked' && <Button disabled={busy} onClick={() => act(() => api.startWarehousePacking(orderNumber, demoToken))}>Start packing</Button>}{['ready_dispatch'].includes(order.warehouse.stage) && <Button disabled={busy} onClick={() => act(() => api.recordWarehouseHandover(orderNumber, demoToken))}>Record rider handover</Button>}</div></Card>{order.warehouse.stage === 'picking' && <BarcodeScanner order={order} token={demoToken} disabled={busy} onConfirmed={result.reload} />}<Card className="p-6"><h2 className="mb-4 text-lg font-extrabold">Picking checklist</h2><div className="space-y-3">{order.items.map((item) => <PickRow key={item.productId} item={item} disabled={order.warehouse.stage !== 'picking' || busy} onPick={(body) => act(() => api.pickWarehouseItem(orderNumber, item.productId, body, demoToken))} />)}</div></Card>{['packing', 'picked'].includes(order.warehouse.stage) && <PackingPanel order={order} busy={busy} act={act} demoToken={demoToken} />}{order.fulfilmentMethod === 'pickup' && order.warehouse.stage === 'ready_pickup' && <Card className="p-6"><h2 className="text-lg font-extrabold">Customer pickup verification</h2><p className="mt-1 text-sm text-ink-muted">Ask the customer for the six-digit pickup PIN shown on their tracking page.</p><div className="mt-4 flex gap-3"><input aria-label="Customer pickup PIN" inputMode="numeric" maxLength={6} value={verification} onChange={(event) => setVerification(event.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="Enter 6-digit pickup PIN" className="rounded-lg border border-surface-border bg-surface-alt px-3 py-2 text-center tracking-widest" /><Button disabled={busy || verification.length !== 6} onClick={() => act(() => api.completeWarehousePickup(orderNumber, verification, demoToken))}>Complete pickup</Button></div></Card>}</div>;
}
function BarcodeScanner({ order, token, disabled, onConfirmed }) {
  const [barcode, setBarcode] = useState('');
  const [message, setMessage] = useState('');
  const [tone, setTone] = useState('neutral');
  const [scanning, setScanning] = useState(false);
  const scan = async (event) => {
    event?.preventDefault();
    const value = barcode.trim();
    if (!/^\d{8,14}$/.test(value)) {
      setTone('error');
      setMessage('Invalid barcode. Enter 8–14 digits.');
      return;
    }
    setScanning(true);
    setMessage('');
    try {
      const result = await api.scanWarehouseBarcode(value, order.orderNumber, token);
      const scanResult = result.data;
      if (!scanResult.matchesExpectedItem) {
        setTone('error');
        setMessage(`${scanResult.product.name} is not an expected item on this order.`);
      } else if (scanResult.pickStatus !== 'pending') {
        setTone('error');
        setMessage(`${scanResult.product.name} was already confirmed. Duplicate scan not counted.`);
      } else {
        const remaining = scanResult.expectedQuantity - scanResult.pickedQuantity;
        await api.pickWarehouseItem(order.orderNumber, scanResult.product.id, { barcode: value, quantity: remaining }, token);
        setTone('success');
        setMessage(`Success: ${scanResult.product.name} confirmed (${remaining} unit${remaining === 1 ? '' : 's'}).`);
        setBarcode('');
        await onConfirmed();
      }
    } catch (error) {
      setTone('error');
      setMessage(error.message.includes('No product') ? 'Product not found for this barcode.' : error.message);
    } finally {
      setScanning(false);
    }
  };
  return <Card className="border-brand/30 bg-brand-soft p-6"><h2 className="text-lg font-extrabold">Scan product for picking</h2><p className="mt-1 text-sm text-ink-muted">Type a barcode or use a USB/Bluetooth scanner focused in this field. Press Enter to scan.</p><form className="mt-4 flex flex-col gap-2 sm:flex-row" onSubmit={scan}><input autoFocus disabled={disabled || scanning} aria-label="Product barcode" inputMode="numeric" value={barcode} onChange={(event) => setBarcode(event.target.value.replace(/\D/g, '').slice(0, 14))} placeholder="Enter or scan barcode" className="flex-1 rounded-lg border border-surface-border bg-surface-card px-3 py-2 font-mono" /><Button type="submit" disabled={disabled || scanning || !barcode}>{scanning ? 'Checking…' : 'Scan and confirm'}</Button></form>{message && <p role="status" className={`mt-3 text-sm font-bold ${tone === 'success' ? 'text-emerald-700' : 'text-rose-700'}`}>{message}</p>}<p className="mt-3 text-xs text-ink-muted">Camera scanning is not enabled in this prototype; no camera library is currently installed.</p></Card>;
}
function PickRow({ item, disabled, onPick }) { const [quantity, setQuantity] = useState(String(item.quantity)); const [issueType, setIssueType] = useState(''); return <div className="flex flex-col gap-3 rounded-xl border border-surface-border p-4 sm:flex-row sm:items-center sm:justify-between"><div><p className="font-bold">{item.name}</p><p className="text-xs text-ink-muted">SKU: {item.sku || 'not set'} · {item.unit} · requested {item.quantity}</p>{item.pickStatus !== 'pending' && <Badge tone={item.pickStatus === 'issue' ? 'warning' : 'success'}>{item.pickStatus === 'issue' ? item.issueType : `picked ${item.pickedQuantity}`}</Badge>}</div><div className="flex flex-wrap items-center gap-2"><input disabled={disabled} type="number" min="0" max={item.quantity} value={quantity} onChange={(event) => setQuantity(event.target.value)} className="w-20 rounded-lg border border-surface-border px-2 py-2" /><select disabled={disabled} value={issueType} onChange={(event) => setIssueType(event.target.value)} className="rounded-lg border border-surface-border px-2 py-2 text-sm"><option value="">Picked</option><option value="short">Short</option><option value="unavailable">Unavailable</option><option value="damaged">Damaged</option></select><Button size="sm" disabled={disabled} onClick={() => onPick({ quantity: Number(quantity), ...(issueType ? { issueType } : {}) })}>Save item</Button></div></div>; }
function PackingPanel({ order, busy, act, demoToken }) { const [productId, setProductId] = useState(order.items.find((item) => item.pickStatus === 'picked')?.productId || ''); const [quantity, setQuantity] = useState('1'); const bags = order.warehouse.bags || []; return <Card className="p-6"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-extrabold">Packing and bags</h2><div className="flex gap-2"><Button size="sm" variant="outline" disabled={!bags.length} onClick={() => window.print()}>Print labels</Button><Button size="sm" variant="outline" disabled={busy} onClick={() => act(() => api.createWarehouseBag(order.orderNumber, demoToken))}>Create bag</Button></div></div>{bags.map((bag) => <div className="mt-4 rounded-xl border border-surface-border p-4" key={bag.bagId}><div className="flex justify-between"><b>{bag.bagId}</b><Badge>{bag.status}</Badge></div>{bag.items?.map((item) => <p className="mt-2 text-sm text-ink-muted" key={`${bag.bagId}-${item.productId}`}>{item.productId} × {item.quantity}</p>)}<div className="mt-4"><DeliveryBagLabelPreview order={order} bag={bag} /></div>{bag.status === 'open' && <Button className="mt-3" size="sm" disabled={busy} onClick={() => act(() => api.packWarehouseBag(order.orderNumber, bag.bagId, demoToken))}>Mark bag packed</Button>}</div>)}{bags.some((bag) => bag.status === 'open') && <div className="mt-5 flex flex-wrap gap-2"><select value={productId} onChange={(event) => setProductId(event.target.value)} className="rounded-lg border border-surface-border px-2 py-2">{order.items.filter((item) => item.pickStatus === 'picked').map((item) => <option key={item.productId} value={item.productId}>{item.name}</option>)}</select><input type="number" min="1" value={quantity} onChange={(event) => setQuantity(event.target.value)} className="w-20 rounded-lg border border-surface-border px-2" /><Button disabled={busy || !bags.length} onClick={() => act(() => api.assignWarehouseBagItem(order.orderNumber, bags.find((bag) => bag.status === 'open').bagId, { productId, quantity: Number(quantity) }, demoToken))}>Assign item to open bag</Button></div>}{bags.length > 0 && bags.every((bag) => bag.status === 'packed') && <Button className="mt-5" disabled={busy} onClick={() => act(() => api.markWarehouseReady(order.orderNumber, demoToken))}>Mark ready for {order.fulfilmentMethod === 'pickup' ? 'customer pickup' : 'dispatch'}</Button>}</Card>; }

export function WarehouseInventoryPage() { const { demoToken } = useTheme(); const result = useLoad(() => api.listWarehouseInventory({}, demoToken), [demoToken]); const adjust = async (item) => { const quantity = window.prompt(`Stock adjustment for ${item.name}`, '1'); if (quantity === null) return; const reason = window.prompt('Reason', 'Warehouse adjustment'); if (!reason) return; try { await api.adjustWarehouseInventory(item.id, { quantity: Number(quantity), reason }, demoToken); await result.reload(); } catch (error) { window.alert(error.message); } }; if (result.loading) return <Spinner label="Loading inventory" />; return <div className="space-y-6"><PageTitle title="Warehouse inventory" description="Shared inventory with admin and storefront. Every adjustment is validated and recorded." /><ErrorState error={result.error} /><div className="overflow-x-auto rounded-2xl border border-surface-border bg-surface-card"><table className="w-full text-left text-sm"><thead className="bg-surface-alt text-xs uppercase text-ink-muted"><tr>{['Product', 'SKU', 'Shelf', 'Available', 'Reserved', 'Threshold', 'Status', ''].map((x) => <th className="px-4 py-3" key={x}>{x}</th>)}</tr></thead><tbody>{(result.data || []).map((item) => <tr className="border-t border-surface-border" key={item.id}><td className="px-4 py-3 font-bold">{item.name}</td><td className="px-4 py-3">{item.sku || '—'}</td><td className="px-4 py-3">{item.shelfLocation || '—'}</td><td className="px-4 py-3">{item.available} {item.unit}</td><td className="px-4 py-3">{item.reserved}</td><td className="px-4 py-3">{item.lowStockThreshold}</td><td className="px-4 py-3"><Badge tone={item.status === 'in_stock' ? 'success' : 'warning'}>{stageName(item.status)}</Badge></td><td className="px-4 py-3"><Button size="sm" variant="outline" onClick={() => adjust(item)}>Adjust</Button></td></tr>)}</tbody></table></div></div>; }
export function WarehouseActivityPage() { const { demoToken } = useTheme(); const result = useLoad(() => api.listWarehouseActivity({}, demoToken), [demoToken]); if (result.loading) return <Spinner label="Loading activity" />; return <div className="space-y-6"><PageTitle title="Activity history" description="Warehouse actions recorded with the demo user and timestamp." /><ErrorState error={result.error} /><Card className="p-5">{result.data?.length ? result.data.map((item) => <div className="border-b border-surface-border py-3 text-sm last:border-0" key={item.id || item._id}><p className="font-bold">{item.message}</p><p className="text-xs text-ink-muted">{item.type} · {item.userName} · {new Date(item.createdAt).toLocaleString()} {item.orderNumber && `· ${item.orderNumber}`}</p></div>) : <p className="text-sm text-ink-muted">No warehouse activity yet.</p>}</Card></div>; }
