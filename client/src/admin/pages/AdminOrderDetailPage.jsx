import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Clock, XCircle } from 'lucide-react';
import { getAdminOrder, updateOrderStatus, decideCancellation } from '../../api/endpoints.js';
import { useApi } from '../../hooks/useApi.js';
import { useTheme } from '../../theme/ThemeProvider.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Card } from '../../components/ui/Card.jsx';
import { SectionHeading } from '../../components/ui/SectionHeading.jsx';
import { formatGhs } from '../../utils/cartMath.js';
import { ORDER_STATUS_LABELS, ORDER_STAGES } from '../../config/storefront.js';
import { CANCELABLE_STATUSES, nextStatusActions } from '../../admin/adminUtils.js';

export function AdminOrderDetailPage() {
  const { orderNumber } = useParams();
  const { demoToken } = useTheme();
  const orderResult = useApi(
    () => getAdminOrder(orderNumber, demoToken),
    [orderNumber, demoToken],
    { pollInterval: 5000 }
  );
  const [actionError, setActionError] = useState('');
  const [cancellationNote, setCancellationNote] = useState('');
  const [cancellationBusy, setCancellationBusy] = useState(false);

  if (orderResult.isLoading) {
    return (
      <div className="flex items-center gap-2 text-sm text-ink-muted">
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-brand/25 border-t-brand" />
        Loading order…
      </div>
    );
  }

  if (orderResult.error || !orderResult.data) {
    return (
      <Alert tone="error" title="Order not available">
        {orderResult.error || 'We could not find that order.'}
      </Alert>
    );
  }

  const order = orderResult.data;
  const status = order.status;
  const currentIndex = ORDER_STAGES.findIndex((stage) => stage.id === status);
  const canCancel = CANCELABLE_STATUSES.includes(status);
  const actions = nextStatusActions(status);

  const runAction = async (nextStatus) => {
    setActionError('');
    try {
      await updateOrderStatus(orderNumber, { status: nextStatus }, demoToken);
      await orderResult.reload();
    } catch (err) {
      setActionError(err.message);
    }
  };

  const decideCancellationRequest = async (decision) => {
    setActionError('');
    setCancellationBusy(true);
    try {
      await decideCancellation(orderNumber, { decision, note: cancellationNote }, demoToken);
      setCancellationNote('');
      await orderResult.reload();
    } catch (err) {
      setActionError(err.message);
    } finally {
      setCancellationBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <Link to="/admin/orders" className="inline-flex items-center gap-1.5 text-xs font-bold text-ink-muted hover:text-brand-dark">
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        Back to orders
      </Link>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-ink">
            Order {order.orderNumber || order.id}
          </h1>
          <p className="mt-1.5 text-sm text-ink-muted">Demo order detail with workflow actions.</p>
        </div>
        <Badge tone="brand">{ORDER_STATUS_LABELS[status] || status}</Badge>
      </div>

      {actionError && <Alert tone="error" title="Status update failed">{actionError}</Alert>}

      {order.cancellation?.status === 'pending' && (
        <Card className="border-brand/30 bg-brand-soft p-6">
          <SectionHeading
            eyebrow="Customer cancellation request"
            title="Pending admin review"
            description={`Reason: ${String(order.cancellation.reason || 'other').replaceAll('_', ' ')} · Requested ${order.cancellation.requestedAt ? new Date(order.cancellation.requestedAt).toLocaleString() : 'time unavailable'}`}
          />
          <p className="mt-4 whitespace-pre-wrap break-words text-sm text-ink">
            {order.cancellation.note || 'No additional explanation was supplied.'}
          </p>
          <label className="mt-4 block text-xs font-bold text-ink" htmlFor="cancellation-decision-note">
            Decision note (optional)
          </label>
          <textarea
            id="cancellation-decision-note"
            value={cancellationNote}
            onChange={(event) => setCancellationNote(event.target.value)}
            maxLength={300}
            className="mt-1.5 min-h-20 w-full rounded-xl border border-surface-border bg-surface-card p-3 text-sm"
            placeholder="Explain the approval or rejection to the customer"
          />
          <div className="mt-4 flex flex-wrap gap-2">
            <Button disabled={cancellationBusy} onClick={() => decideCancellationRequest('approve')}>
              {cancellationBusy ? 'Saving…' : 'Approve cancellation'}
            </Button>
            <Button disabled={cancellationBusy} variant="outline" onClick={() => decideCancellationRequest('reject')}>
              Reject request
            </Button>
          </div>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-6">
          <SectionHeading
            eyebrow="Customer"
            title="Customer information"
            description="Sample identity stored on the order."
          />
          <dl className="mt-4 space-y-2 text-sm">
            <div className="flex justify-between gap-4 border-b border-surface-border pb-2">
              <dt className="text-ink-muted">Name</dt>
              <dd className="text-right font-semibold text-ink">{order.customerName}</dd>
            </div>
            <div className="flex justify-between gap-4 border-b border-surface-border pb-2">
              <dt className="text-ink-muted">Phone</dt>
              <dd className="text-right font-semibold text-ink">{order.customerPhone}</dd>
            </div>
            <div className="flex justify-between gap-4 border-b border-surface-border pb-2">
              <dt className="text-ink-muted">Fulfilment</dt>
              <dd className="text-right font-semibold text-ink">
                {order.fulfilmentMethod === 'pickup' ? 'Pickup' : 'Delivery'}
              </dd>
            </div>
            {order.deliveryArea && (
              <div className="flex justify-between gap-4 border-b border-surface-border pb-2">
                <dt className="text-ink-muted">Delivery area</dt>
                <dd className="text-right font-semibold text-ink">{order.deliveryArea}</dd>
              </div>
            )}
            {order.deliveryAddress && (
              <div className="flex justify-between gap-4 border-b border-surface-border pb-2">
                <dt className="text-ink-muted">Delivery address</dt>
                <dd className="text-right font-semibold text-ink">{order.deliveryAddress}</dd>
              </div>
            )}
          </dl>
        </Card>

        <Card className="p-6">
          <SectionHeading
            eyebrow="Delivery journey"
            title="Status timeline"
            description="Workflow steps for this demo order."
          />
          <ol className="mt-6 space-y-0">
            {ORDER_STAGES.map((stage, index) => {
              const reached = index <= currentIndex;
              return (
                <li key={stage.id} className="flex gap-4">
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 ${
                      reached
                        ? 'border-brand bg-brand text-brand-on'
                        : 'border-surface-border bg-surface-alt text-ink-muted'
                    }`}
                  >
                    {reached ? <CheckCircle2 className="h-4 w-4" /> : <Clock className="h-4 w-4" />}
                  </span>
                  {index < ORDER_STAGES.length - 1 && (
                    <span
                      className={`h-10 w-0.5 ${reached ? 'bg-brand/40' : 'bg-surface-border'}`}
                    />
                  )}
                  <div className="pb-6">
                    <p className={`text-sm font-bold ${reached ? 'text-ink' : 'text-ink-muted'}`}>
                      {stage.title}
                    </p>
                    <p className="text-xs text-ink-muted">{stage.detail}</p>
                  </div>
                </li>
              );
            })}
            {status === 'cancelled' && (
              <li className="flex gap-4">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 border-rose-200 bg-rose-50 text-rose-700">
                  <XCircle className="h-4 w-4" />
                </span>
                <div className="pb-6">
                  <p className="text-sm font-bold text-rose-700">Cancelled</p>
                  <p className="text-xs text-ink-muted">This demo order was cancelled.</p>
                </div>
              </li>
            )}
          </ol>
          {order.updatedAt && (
            <p className="mt-2 text-xs text-ink-muted">
              Last updated: {new Date(order.updatedAt).toLocaleString()}
            </p>
          )}
        </Card>
      </div>

      {order.fulfilmentMethod === 'delivery' && (
        <Card className="p-6">
          <SectionHeading
            eyebrow="Rider assignment"
            title={order.rider?.riderName || 'No rider assigned'}
            description={
              order.rider?.assignedAt
                ? `Assigned ${new Date(order.rider.assignedAt).toLocaleString()} · ${order.rider.status || 'assigned'}`
                : 'Rider assignment is managed from Delivery oversight after warehouse handover.'
            }
          />
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Badge tone={order.rider?.riderId ? 'success' : 'warning'}>
              {order.rider?.riderId ? order.rider.status || 'assigned' : 'Unassigned'}
            </Badge>
            <Link
              to="/admin/deliveries"
              className="rounded-xl border border-surface-border px-4 py-2 text-sm font-bold text-brand hover:border-brand"
            >
              Open rider deliveries
            </Link>
          </div>
        </Card>
      )}

      <Card className="p-6">
        <SectionHeading
          eyebrow="Items"
          title="Ordered items"
          description={`${Array.isArray(order.items) ? order.items.length : 0} line items.`}
        />
        {Array.isArray(order.items) && order.items.length > 0 ? (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs font-bold uppercase tracking-wider text-ink-muted">
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">Unit</th>
                  <th className="px-4 py-3">Qty</th>
                  <th className="px-4 py-3">Unit price</th>
                  <th className="px-4 py-3">Line total</th>
                </tr>
              </thead>
              <tbody>
                {order.items.map((item) => (
                  <tr key={item.productId} className="border-t border-surface-border">
                    <td className="px-4 py-3 font-semibold text-ink">{item.name}</td>
                    <td className="px-4 py-3 text-ink-muted">{item.unit || '—'}</td>
                    <td className="px-4 py-3 tabular-nums text-ink">{item.quantity}</td>
                    <td className="px-4 py-3 tabular-nums text-ink">{formatGhs(Number(item.unitPriceGhs) || 0)}</td>
                    <td className="px-4 py-3 tabular-nums text-ink">
                      {formatGhs(Number(item.lineTotalGhs ?? (item.unitPriceGhs || 0) * item.quantity) || 0)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-4 text-sm text-ink-muted">No items recorded for this order.</p>
        )}
        <dl className="mt-4 space-y-2 border-t border-surface-border pt-4 text-sm">
          <div className="flex justify-between">
            <dt className="text-ink-muted">Subtotal</dt>
            <dd className="font-semibold text-ink">{formatGhs(Number(order.subtotalGhs) || 0)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-ink-muted">Delivery fee</dt>
            <dd className="font-semibold text-ink">{formatGhs(Number(order.deliveryFeeGhs) || 0)}</dd>
          </div>
          <div className="flex justify-between border-t border-surface-border pt-3">
            <dt className="font-bold text-ink">Total</dt>
            <dd className="text-2xl font-extrabold tabular-nums text-brand-dark">
              {formatGhs(Number(order.totalGhs) || 0)}
            </dd>
          </div>
        </dl>
      </Card>

      <Card className="p-6">
        <SectionHeading
          eyebrow="Payment & delivery"
          title="Payment and delivery"
          description="Simulated prototype fields only."
        />
        <dl className="mt-4 space-y-2 text-sm">
          <div className="flex justify-between gap-4">
            <dt className="text-ink-muted">Fulfilment method</dt>
            <dd className="text-right font-semibold text-ink">
              {order.fulfilmentMethod === 'pickup' ? 'Pickup' : 'Delivery'}
            </dd>
          </div>
          {order.deliveryArea && (
            <div className="flex justify-between gap-4">
              <dt className="text-ink-muted">Delivery area</dt>
              <dd className="text-right font-semibold text-ink">{order.deliveryArea}</dd>
            </div>
          )}
          {order.deliveryAddress && (
            <div className="flex justify-between gap-4">
              <dt className="text-ink-muted">Delivery address</dt>
              <dd className="text-right font-semibold text-ink">{order.deliveryAddress}</dd>
            </div>
          )}
          <div className="flex justify-between gap-4">
            <dt className="text-ink-muted">Payment method</dt>
            <dd className="text-right font-semibold text-ink">{order.payment?.method || 'simulated'}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-ink-muted">Payment status</dt>
            <dd className="text-right font-semibold text-ink">{order.payment?.status || 'simulated_paid'}</dd>
          </div>
          {order.payment?.reference && (
            <div className="flex justify-between gap-4">
              <dt className="text-ink-muted">Payment reference</dt>
              <dd className="text-right font-semibold text-ink">{order.payment.reference}</dd>
            </div>
          )}
        </dl>
      </Card>

      <Card className="p-6">
        <SectionHeading
          eyebrow="Workflow actions"
          title="Change order status"
          description="Available transitions for the current status."
        />
        <div className="mt-4 flex flex-wrap gap-3">
          {actions.map((action) => (
            <Button key={action.status} onClick={() => runAction(action.status)}>
              {action.label}
            </Button>
          ))}
          {canCancel && (
            <Button variant="outline" onClick={() => runAction('cancelled')}>
              Cancel order
            </Button>
          )}
          {!canCancel && status !== 'delivered' && status !== 'cancelled' && actions.length === 0 && (
            <p className="text-sm text-ink-muted">No further status transitions are available.</p>
          )}
        </div>
      </Card>
    </div>
  );
}
