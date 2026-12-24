import { useTheme } from '../../theme/ThemeProvider.jsx';
import { getAdminDashboard } from '../../api/endpoints.js';
import { useApi } from '../../hooks/useApi.js';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Card } from '../../components/ui/Card.jsx';
import { SectionHeading } from '../../components/ui/SectionHeading.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { formatGhs } from '../../utils/cartMath.js';
import { ORDER_STATUS_LABELS } from '../../config/storefront.js';

function StatCard({ label, value, hint }) {
  return (
    <Card className="p-5">
      <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-ink-muted">{label}</p>
      <p className="mt-2 text-3xl font-extrabold tabular-nums text-ink">{value}</p>
      {hint && <p className="mt-1 text-xs text-ink-muted">{hint}</p>}
    </Card>
  );
}

export function AdminDashboardPage() {
  const { demoToken } = useTheme();
  const dashboard = useApi(() => getAdminDashboard(demoToken), [demoToken]);

  if (dashboard.isLoading) {
    return (
      <div className="flex items-center gap-2 text-sm text-ink-muted">
        <Spinner label="Loading dashboard" /> Loading dashboard…
      </div>
    );
  }

  if (dashboard.error) {
    return (
      <Alert tone="error" title="Could not load the admin dashboard">
        {dashboard.error}
      </Alert>
    );
  }

  const stats = dashboard.data || {};
  const totalOrders = Number(stats.totalOrders) || 0;
  const awaitingProcessing = Number(stats.awaitingProcessing) || 0;
  const inProgress = Number(stats.inProgress) || 0;
  const completed = Number(stats.completed) || 0;
  const totalProducts = Number(stats.totalProducts) || 0;
  const lowStockCount = Number(stats.lowStockCount) || 0;
  const revenue = Number(stats.revenue);
  const recentOrders = Array.isArray(stats.recentOrders) ? stats.recentOrders : [];
  const popularProducts = Array.isArray(stats.popularProducts) ? stats.popularProducts : [];
  const statusBreakdown = stats.statusBreakdown || {};

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight text-ink">Admin dashboard</h1>
        <p className="mt-1.5 text-sm text-ink-muted">
          Sample business overview calculated from the prototype data.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total orders" value={totalOrders} />
        <StatCard label="Awaiting processing" value={awaitingProcessing} />
        <StatCard label="In progress" value={inProgress} />
        <StatCard label="Completed" value={completed} />
        <StatCard label="Total products" value={totalProducts} />
        <StatCard label="Low-stock products" value={lowStockCount} />
        <StatCard
          label="Sample revenue (calculated)"
          value={Number.isFinite(revenue) ? formatGhs(revenue) : '—'}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-6">
          <SectionHeading
            eyebrow="Recent orders"
            title="Recent orders"
            description="Five most recent demo orders."
          />
          {recentOrders.length === 0 ? (
            <p className="mt-4 text-sm text-ink-muted">No orders recorded yet.</p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs font-bold uppercase tracking-wider text-ink-muted">
                    <th className="pb-2 pr-4">Order</th>
                    <th className="pb-2 pr-4">Customer</th>
                    <th className="pb-2 pr-4">Total</th>
                    <th className="pb-2">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {recentOrders.map((order) => (
                    <tr key={order.orderNumber || order.id} className="border-t border-surface-border">
                      <td className="py-2 pr-4 font-mono text-xs font-bold text-ink">
                        {order.orderNumber || order.id}
                      </td>
                      <td className="py-2 pr-4 text-ink">{order.customerName}</td>
                      <td className="py-2 pr-4 tabular-nums text-ink">
                        {formatGhs(Number(order.totalGhs) || 0)}
                      </td>
                      <td className="py-2">
                        <Badge tone="brand">{ORDER_STATUS_LABELS[order.status] || order.status}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card className="p-6">
          <SectionHeading
            eyebrow="Top sellers"
            title="Popular products"
            description="Top five by total quantity across non-cancelled orders."
          />
          {popularProducts.length === 0 ? (
            <p className="mt-4 text-sm text-ink-muted">No popular products yet.</p>
          ) : (
            <ul className="mt-4 space-y-2 text-sm">
              {popularProducts.map((product, index) => (
                <li key={product.id || product.name} className="flex items-center justify-between">
                  <span className="font-semibold text-ink">
                    {index + 1}. {product.name || product.id}
                  </span>
                  <span className="text-ink-muted">{product.totalQuantity ?? product.quantity ?? 0} units</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card className="p-6">
        <SectionHeading
          eyebrow="Status overview"
          title="Order status overview"
          description="Counts per order status."
        />
        <div className="mt-4 flex flex-wrap gap-2">
          {['placed', 'confirmed', 'packing', 'out_for_delivery', 'delivered', 'cancelled'].map(
            (status) => (
              <Badge key={status} tone="neutral">
                {ORDER_STATUS_LABELS[status] || status}: {statusBreakdown[status] || 0}
              </Badge>
            )
          )}
        </div>
      </Card>
    </div>
  );
}
