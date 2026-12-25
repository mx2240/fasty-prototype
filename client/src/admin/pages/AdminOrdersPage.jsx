import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Search } from 'lucide-react';
import { listAdminOrders, listCancellationRequests } from '../../api/endpoints.js';
import { useApi } from '../../hooks/useApi.js';
import { useTheme } from '../../theme/ThemeProvider.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Card } from '../../components/ui/Card.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { formatGhs } from '../../utils/cartMath.js';
import { ORDER_STATUS_LABELS } from '../../config/storefront.js';
import { ORDER_STATUSES } from '../../admin/adminUtils.js';

export function AdminOrdersPage() {
  const { demoToken } = useTheme();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');

  const ordersResult = useApi(
    () => listAdminOrders({ status, search }, demoToken),
    [status, search, demoToken],
    { pollInterval: 5000 }
  );
  const cancellationResult = useApi(() => listCancellationRequests(demoToken), [demoToken]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight text-ink">Orders</h1>
        <p className="mt-1.5 text-sm text-ink-muted">
          Demo orders with simulated payment fields.
        </p>
      </div>

      {!cancellationResult.isLoading && !cancellationResult.error && (
        <Card className="border-brand/30 bg-brand-soft p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold">Cancellation requests</h2>
              <p className="mt-1 text-sm text-ink-muted">Customer requests waiting for an admin decision.</p>
            </div>
            <Badge tone={cancellationResult.data?.length ? 'warning' : 'success'}>
              {cancellationResult.data?.length || 0} pending
            </Badge>
          </div>
          {cancellationResult.data?.length > 0 && (
            <div className="mt-4 space-y-2">
              {cancellationResult.data.map((order) => (
                <Link
                  key={order.orderNumber}
                  to={`/admin/orders/${encodeURIComponent(order.orderNumber)}`}
                  className="block rounded-xl border border-brand/20 bg-surface-card p-3 text-sm hover:border-brand"
                >
                  <span className="font-bold">{order.orderNumber}</span>
                  <span className="ml-2 text-ink-muted">{order.customerName} · {String(order.cancellation.reason || 'other').replaceAll('_', ' ')}</span>
                </Link>
              ))}
            </div>
          )}
        </Card>
      )}

      <div className="flex flex-col gap-3 rounded-2xl border border-surface-border bg-surface-card p-4 shadow-soft sm:flex-row sm:items-center">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
          <label htmlFor="admin-order-search" className="sr-only">Search orders</label>
          <input
            id="admin-order-search"
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by order number or customer…"
            className="h-11 w-full rounded-xl border border-surface-border bg-surface-alt pl-10 pr-4 text-sm text-ink focus:border-brand focus:bg-surface-card sm:max-w-xs"
          />
        </div>
        <label htmlFor="admin-order-status" className="block text-xs font-bold uppercase tracking-wider text-ink-muted">
          Status
        </label>
        <select
          id="admin-order-status"
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          className="h-11 rounded-xl border border-surface-border bg-surface-alt px-3 text-sm font-semibold text-ink focus:border-brand"
        >
          <option value="">All statuses</option>
          {ORDER_STATUSES.map((option) => (
            <option key={option} value={option}>
              {ORDER_STATUS_LABELS[option] || option}
            </option>
          ))}
        </select>
      </div>

      {ordersResult.isLoading ? (
        <div className="flex items-center gap-2 text-sm text-ink-muted">
          <Spinner label="Loading orders" /> Loading orders…
        </div>
      ) : ordersResult.error ? (
        <Alert tone="error" title="Could not load orders">
          {ordersResult.error}
        </Alert>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs font-bold uppercase tracking-wider text-ink-muted">
                  <th className="px-4 py-3">Order</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Items</th>
                  <th className="px-4 py-3">Total</th>
                  <th className="px-4 py-3">Method</th>
                  <th className="px-4 py-3">Payment</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody>
                {(ordersResult.data || []).map((order) => (
                  <tr key={order.orderNumber || order.id} className="border-t border-surface-border">
                    <td className="px-4 py-3 font-mono text-xs font-bold text-ink">
                      <Link to={`/admin/orders/${encodeURIComponent(order.orderNumber || order.id)}`}>
                        {order.orderNumber || order.id}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-ink">
                      {order.customerName}
                      <span className="block text-xs text-ink-muted">{order.customerPhone}</span>
                    </td>
                    <td className="px-4 py-3 text-ink-muted">
                      {(order.createdAt || order.updatedAt || '').slice(0, 10)}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-ink">{Array.isArray(order.items) ? order.items.length : 0}</td>
                    <td className="px-4 py-3 tabular-nums text-ink">
                      {formatGhs(Number(order.totalGhs) || 0)}
                    </td>
                    <td className="px-4 py-3 text-ink-muted">
                      {order.fulfilmentMethod === 'pickup' ? 'Pickup' : 'Delivery'}
                    </td>
                    <td className="px-4 py-3 text-ink-muted">
                      {order.payment?.method || 'simulated'} · {order.payment?.status || 'simulated_paid'}
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone="brand">{ORDER_STATUS_LABELS[order.status] || order.status}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {(ordersResult.data || []).length === 0 && (
              <p className="px-4 py-8 text-center text-sm text-ink-muted">No orders match the current filters.</p>
            )}
          </div>
        </Card>
      )}
    </div>
  );
}
