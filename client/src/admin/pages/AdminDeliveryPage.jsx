import { useState } from 'react';
import { useTheme } from '../../theme/ThemeProvider.jsx';
import { listAdminDeliveries, assignAdminRider } from '../../api/endpoints.js';
import { useApi } from '../../hooks/useApi.js';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Card } from '../../components/ui/Card.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';

export function AdminDeliveryPage() {
  const { demoToken, demoUsers } = useTheme();
  const [error, setError] = useState('');
  const result = useApi(() => listAdminDeliveries({}, demoToken), [demoToken]);
  const riders = demoUsers.filter((user) => user.role === 'rider' && user.isActive !== false);
  const assign = async (orderNumber, riderId) => {
    setError('');
    try { await assignAdminRider(orderNumber, riderId, demoToken); await result.reload(); }
    catch (err) { setError(err.message); }
  };
  if (result.isLoading) return <Spinner label="Loading deliveries" />;
  return <div className="space-y-6"><div><h1 className="text-3xl font-extrabold">Delivery oversight</h1><p className="mt-1.5 text-sm text-ink-muted">Assign active riders only after warehouse handover. Automatic dispatch and GPS are not implemented.</p></div>{error && <Alert tone="error" title="Assignment failed">{error}</Alert>}<Card className="overflow-hidden"><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-surface-alt text-xs uppercase text-ink-muted"><tr>{['Order', 'Destination', 'Warehouse', 'Rider', 'Status', 'Action'].map((x) => <th className="px-4 py-3" key={x}>{x}</th>)}</tr></thead><tbody>{(result.data || []).map((order) => <tr className="border-t border-surface-border" key={order.orderNumber}><td className="px-4 py-3 font-bold">{order.orderNumber}</td><td className="px-4 py-3">{order.deliveryAddress || order.deliveryArea}</td><td className="px-4 py-3"><Badge>{order.warehouse?.handedOverAt ? 'Handed over' : order.warehouse?.stage}</Badge></td><td className="px-4 py-3">{order.rider?.riderName || 'Unassigned'}</td><td className="px-4 py-3"><Badge tone={order.rider?.status === 'issue' ? 'warning' : 'brand'}>{order.rider?.status || 'unassigned'}</Badge></td><td className="px-4 py-3">{order.warehouse?.handedOverAt && !['delivered'].includes(order.rider?.status) ? <select defaultValue="" onChange={(event) => event.target.value && assign(order.orderNumber, event.target.value)} className="rounded-lg border border-surface-border px-2 py-2"><option value="">Assign rider…</option>{riders.map((rider) => <option key={rider.id} value={rider.id}>{rider.name}</option>)}</select> : <span className="text-xs text-ink-muted">Waiting for warehouse handover</span>}</td></tr>)}</tbody></table></div></Card></div>;
}
