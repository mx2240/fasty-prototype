import { useState } from 'react';
import { useTheme } from '../../theme/ThemeProvider.jsx';
import { listAdminDeliveries, listAdminDeliveryIssues, assignAdminRider } from '../../api/endpoints.js';
import { useApi } from '../../hooks/useApi.js';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Card } from '../../components/ui/Card.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';

const warehouseReason = (order) => {
  if (order.fulfilmentMethod !== 'delivery') return 'Pickup orders do not need rider assignment.';
  if (order.warehouse?.stage !== 'ready_dispatch') {
    return `Warehouse stage is “${String(order.warehouse?.stage || 'new').replaceAll('_', ' ')}”; picking, packing and readiness are required.`;
  }
  if (!order.warehouse?.handedOverAt) return 'Warehouse must record dispatch handover before assignment.';
  return '';
};

export function AdminDeliveryPage() {
  const { demoToken, demoUsers } = useTheme();
  const [error, setError] = useState('');
  const result = useApi(
    () => listAdminDeliveries({}, demoToken),
    [demoToken],
    { pollInterval: 5000 }
  );
  const issuesResult = useApi(
    () => listAdminDeliveryIssues(demoToken),
    [demoToken],
    { pollInterval: 5000 }
  );
  const riders = demoUsers.filter((user) => user.role === 'rider' && user.isActive !== false);
  const assign = async (orderNumber, riderId) => {
    setError('');
    try { await assignAdminRider(orderNumber, riderId, demoToken); await result.reload(); }
    catch (err) { setError(err.message); }
  };
  if (result.isLoading) return <Spinner label="Loading deliveries" />;
  return <div className="space-y-6"><div><h1 className="text-3xl font-extrabold">Rider deliveries</h1><p className="mt-1.5 text-sm text-ink-muted">Assign active riders after warehouse preparation and dispatch handover. Automatic dispatch and GPS are not implemented.</p></div>{result.error && <Alert tone="error" title="Could not load rider deliveries">{result.error}</Alert>}{error && <Alert tone="error" title="Assignment failed">{error}</Alert>}<Card className="overflow-hidden"><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-surface-alt text-xs uppercase text-ink-muted"><tr>{['Order', 'Destination', 'Warehouse', 'Rider', 'Status', 'Action'].map((x) => <th className="px-4 py-3" key={x}>{x}</th>)}</tr></thead><tbody>{(result.data || []).map((order) => { const reason = warehouseReason(order); const canAssign = !reason && !['delivered', 'collected'].includes(order.rider?.status); return <tr className="border-t border-surface-border align-top" key={order.orderNumber}><td className="px-4 py-3 font-bold"><a className="text-brand hover:underline" href={`/admin/orders/${order.orderNumber}`}>{order.orderNumber}</a><p className="mt-1 text-xs font-normal text-ink-muted">{order.customerName}</p></td><td className="px-4 py-3">{order.deliveryAddress || order.deliveryArea || '—'}</td><td className="px-4 py-3"><Badge tone={reason ? 'warning' : 'success'}>{order.warehouse?.handedOverAt ? 'Handed over' : String(order.warehouse?.stage || 'new').replaceAll('_', ' ')}</Badge>{reason && <p className="mt-2 max-w-xs text-xs text-ink-muted">{reason}</p>}</td><td className="px-4 py-3">{order.rider?.riderName || 'Unassigned'}{order.rider?.assignedAt && <p className="mt-1 text-xs text-ink-muted">{new Date(order.rider.assignedAt).toLocaleString()}</p>}</td><td className="px-4 py-3"><Badge tone={order.rider?.status === 'issue' ? 'warning' : 'brand'}>{order.rider?.status || 'unassigned'}</Badge></td><td className="px-4 py-3">{canAssign ? <select defaultValue="" aria-label={`Assign rider to ${order.orderNumber}`} onChange={(event) => event.target.value && assign(order.orderNumber, event.target.value)} className="rounded-lg border border-surface-border bg-surface-card px-2 py-2"><option value="">{order.rider?.riderId ? 'Reassign rider…' : 'Assign rider…'}</option>{riders.map((rider) => <option key={rider.id} value={rider.id}>{rider.name} · {rider.area || rider.email}</option>)}</select> : <span className="text-xs text-ink-muted">{order.rider?.status === 'delivered' ? 'Delivery completed' : order.rider?.status === 'collected' ? 'Already collected' : 'Not eligible yet'}</span>}</td></tr>; })}</tbody></table></div>{!result.error && !result.data?.length && <p className="p-8 text-center text-sm text-ink-muted">No delivery orders are available yet. Complete warehouse handover first.</p>}</Card><section className="space-y-3"><div><h2 className="text-xl font-extrabold">Delivery issues</h2><p className="mt-1 text-sm text-ink-muted">Rider reports requiring admin review. Full explanations are preserved below.</p></div>{issuesResult.error && <Alert tone="error" title="Could not load delivery issues">{issuesResult.error}</Alert>}{!issuesResult.error && !issuesResult.isLoading && !issuesResult.data?.length && <Card className="p-6 text-sm text-ink-muted">No rider-reported delivery issues.</Card>}{issuesResult.data?.map((order) => <Card className="p-5" key={order.orderNumber}><details><summary className="cursor-pointer list-none"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-extrabold">{order.orderNumber}</p><p className="mt-1 text-sm text-ink-muted">{order.rider?.riderName || 'Unknown rider'} · {order.rider?.issueType ? order.rider.issueType.replaceAll('_', ' ') : 'Other issue'}</p></div><div className="flex items-center gap-2"><Badge tone="warning">Needs review</Badge><span className="text-xs text-ink-muted">{order.rider?.issueAt ? new Date(order.rider.issueAt).toLocaleString() : 'Time unavailable'}</span></div></div></summary><div className="mt-4 border-t border-surface-border pt-4"><p className="text-xs font-bold uppercase tracking-wide text-ink-muted">Rider explanation</p><p className="mt-2 whitespace-pre-wrap break-words text-sm text-ink">{order.rider?.issueNote || 'No explanation was supplied.'}</p></div></details></Card>)}</section></div>;
}
