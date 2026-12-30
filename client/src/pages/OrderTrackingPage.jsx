import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Clock, PackageSearch, ShieldAlert } from 'lucide-react';
import { getOrder, requestOrderCancellation } from '../api/endpoints.js';
import { useApi } from '../hooks/useApi.js';
import { OrderDetails, OrderReference } from '../components/orders/OrderDetails.jsx';
import { Alert } from '../components/ui/Alert.jsx';
import { Badge } from '../components/ui/Badge.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card } from '../components/ui/Card.jsx';
import { SectionHeading } from '../components/ui/SectionHeading.jsx';
import { Spinner } from '../components/ui/Spinner.jsx';
import { getCustomerTimeline, getFulfilmentLifecycle, getPaymentLifecycle, getCancellationLifecycle } from '../utils/lifecycle.js';
import { normalizeApiError } from '../utils/apiErrors.js';
import { useTheme } from '../theme/ThemeProvider.jsx';

const cancellationReasons = [
  ['changed_mind', 'Changed my mind.'],
  ['ordered_by_mistake', 'Ordered by mistake.'],
  ['incorrect_address', 'Incorrect delivery address.'],
  ['wrong_products', 'Ordered the wrong products.'],
  ['delivery_too_long', 'Delivery is taking too long.'],
  ['other', 'Other']
];

export function OrderTrackingPage() {
  const { orderNumber } = useParams();
  const { demoToken, demoUser } = useTheme();
  const [showCancellation, setShowCancellation] = useState(false);
  const [cancelReason, setCancelReason] = useState('changed_mind');
  const [cancelNote, setCancelNote] = useState('');
  const [cancelBusy, setCancelBusy] = useState(false);
  const [cancelMessage, setCancelMessage] = useState('');

  const tracking = useApi(() => getOrder(orderNumber, demoToken), [orderNumber, demoToken], { pollInterval: 5000 });
  const order = tracking.data;
  const error = tracking.errorObject
    ? normalizeApiError(tracking.errorObject)
    : (tracking.error ? normalizeApiError({ status: 0, message: tracking.error }) : null);
  const isLoading = tracking.isLoading;

  if (isLoading) {
    return (
      <div className="mx-auto flex max-w-3xl items-center gap-2 px-4 py-20 text-sm text-ink-muted">
        <Spinner label="Loading order" /> Loading order status…
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <Alert tone="error" title="Order not found">
          {error || 'We could not find a demo order with that reference.'}
        </Alert>
        <Link to="/track" className="mt-5 inline-block">
          <Button variant="outline">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to order tracking
          </Button>
        </Link>
      </div>
    );
  }

  const fulfilment = getFulfilmentLifecycle(order);
  const paymentLifecycle = getPaymentLifecycle(order.payment);
  const cancellationLifecycle = getCancellationLifecycle(order);
  const cancellationStatus = order.cancellation?.status || '';
  const processingStages = ['picking', 'picked', 'packing', 'packed', 'ready_dispatch', 'ready_pickup'];
  const directCancellation = ['placed', 'confirmed'].includes(order.status)
    && order.warehouse?.stage === 'new'
    && !order.warehouse?.claimedBy;
  const requestCancellationEligible = processingStages.includes(order.warehouse?.stage)
    && !order.rider?.riderId
    && !['delivered', 'out_for_delivery', 'cancelled'].includes(order.status);
  const cancellationUnavailable = order.status === 'out_for_delivery'
    || order.status === 'delivered'
    || order.status === 'cancelled'
    || Boolean(order.rider?.riderId);
  const submitCancellation = async () => {
    setCancelBusy(true);
    setCancelMessage('');
    try {
      const result = await requestOrderCancellation(orderNumber, {
        reason: cancelReason,
        note: cancelReason === 'other' ? cancelNote : cancelNote
      }, demoToken);
      tracking.reload();
      setShowCancellation(false);
      setCancelNote('');
      setCancelMessage(result.message || 'Cancellation request submitted.');
    } catch (err) {
      setCancelMessage(err.message);
    } finally {
      setCancelBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Badge tone="brand">Demo order tracking</Badge>
          <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
            Order status
          </h1>
          <p className="mt-1.5 text-sm text-ink-muted">
            Initial workflow status for your simulated FASTY prototype order.
          </p>
        </div>
        <OrderReference orderNumber={order.orderNumber} />
      </div>

      <Card className="p-6 sm:p-8">
        <SectionHeading
          eyebrow="Live demo workflow"
          title="Delivery journey"
          description="This timeline reflects the shared order record as the demo team fulfils, dispatches and completes your order."
        />

        <ol className="mt-7 space-y-0">
          {getCustomerTimeline(order).map((stage, index, timeline) => {
            const reached = stage.reached;
            const current = reached && (index === timeline.length - 1 || !timeline[index + 1].reached);
            return (
              <li key={stage.id} className="flex gap-4">
                <div className="flex flex-col items-center">
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 ${
                      reached
                        ? 'border-brand bg-brand text-brand-on'
                        : 'border-surface-border bg-surface-alt text-ink-muted'
                    }`}
                    aria-hidden="true"
                  >
                    {reached ? (
                      <CheckCircle2 className="h-4 w-4" />
                    ) : (
                      <Clock className="h-4 w-4" />
                    )}
                  </span>
                  {index < timeline.length - 1 && (
                    <span
                      className={`h-10 w-0.5 ${reached && !current ? 'bg-brand/40' : 'bg-surface-border'}`}
                      aria-hidden="true"
                    />
                  )}
                </div>
                <div className="pb-6">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className={`text-sm font-bold ${reached ? 'text-ink' : 'text-ink-muted'}`}>
                      {stage.title}
                    </p>
                    {current && <Badge tone="brand">Current status</Badge>}
                    {!reached && <Badge tone="neutral">Pending</Badge>}
                  </div>
                  <p className="mt-1 text-xs text-ink-muted">{stage.detail}</p>
                </div>
              </li>
            );
          })}
        </ol>

        <div className="mt-2 flex flex-wrap gap-3 border-t border-surface-border pt-5 text-xs text-ink-muted">
          <span className="flex items-center gap-1.5">
            <ShieldAlert className="h-4 w-4 text-brand" aria-hidden="true" />
            No live GPS tracking or rider location is simulated.
          </span>
          <span className="flex items-center gap-1.5">
            <PackageSearch className="h-4 w-4 text-brand" aria-hidden="true" />
            Payment status: simulated ({order.payment?.status || 'simulated_paid'}).
          </span>
          {order.updatedAt && (
            <span>Last updated: {new Date(order.updatedAt).toLocaleString()}</span>
          )}
        </div>
      </Card>

      {order.rider?.deliveryPin && !order.rider?.deliveryPinUsedAt && (
        <Card className="border-brand/30 bg-brand-soft p-6">
          <SectionHeading
            eyebrow="Simulated prototype verification"
            title="Your delivery PIN"
            description="Share this demo PIN with the rider only when your order arrives. This is not a production security credential."
          />
          <p className="mt-4 text-4xl font-extrabold tracking-[0.3em] text-brand">{order.rider.deliveryPin}</p>
        </Card>
      )}

      {order.fulfilmentMethod === 'pickup'
        && order.warehouse?.stage === 'ready_pickup'
        && order.warehouse?.pickupPin
        && !order.warehouse?.pickupPinUsedAt && (
        <Card className="border-brand/30 bg-brand-soft p-6">
          <SectionHeading
            eyebrow="Simulated prototype verification"
            title="Your pickup PIN"
            description="Show this demo PIN to warehouse staff when collecting your order. It is hidden after successful verification."
          />
          <p className="mt-4 text-4xl font-extrabold tracking-[0.3em] text-brand">{order.warehouse.pickupPin}</p>
        </Card>
      )}

      <OrderDetails order={order} />

      <Card className="border-surface-border p-6">
        {cancellationLifecycle.status === 'approved' ? (
          <>
            <Badge tone="neutral">{cancellationLifecycle.label}</Badge>
            <p className="mt-2 text-sm text-ink-muted">{cancellationLifecycle.explanation}</p>
          </>
        ) : cancellationLifecycle.status === 'pending' ? (
          <>
            <Badge tone="warning">{cancellationLifecycle.label}</Badge>
            <p className="mt-2 text-sm text-ink-muted">{cancellationLifecycle.explanation}</p>
          </>
        ) : cancellationLifecycle.status === 'rejected' ? (
          <>
            <Badge tone="brand">{cancellationLifecycle.label}</Badge>
            <p className="mt-2 text-sm text-ink-muted">{cancellationLifecycle.explanation}</p>
          </>
        ) : cancellationUnavailable ? (
          <>
            <Badge tone="neutral">Cancellation unavailable</Badge>
            <p className="mt-2 text-sm text-ink-muted">This order is already out for delivery, assigned to a rider, delivered, or cancelled. Please contact FASTY support.</p>
          </>
        ) : (directCancellation || requestCancellationEligible) ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-extrabold">Need to cancel this order?</h2>
                <p className="mt-1 text-sm text-ink-muted">{directCancellation ? 'Orders not yet in warehouse processing can be cancelled immediately.' : 'This order is being processed; your request will be reviewed by an admin.'}</p>
              </div>
              <Button variant="outline" onClick={() => { setCancelMessage(''); setShowCancellation(true); }}>
                Request cancellation
              </Button>
            </div>
            {showCancellation && (
              <div className="mt-5 rounded-xl border border-brand/30 bg-brand-soft p-4">
                <h3 className="font-extrabold">Confirm cancellation request</h3>
                <p className="mt-1 text-sm text-ink-muted">You are requesting cancellation of this simulated order. Confirm a reason below.</p>
                <label className="mt-4 block text-xs font-bold text-ink" htmlFor="cancel-reason">Reason</label>
                <select id="cancel-reason" value={cancelReason} onChange={(event) => setCancelReason(event.target.value)} className="mt-1.5 h-11 w-full rounded-xl border border-surface-border bg-surface-card px-3 text-sm">
                  {cancellationReasons.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
                {cancelReason === 'other' && <textarea value={cancelNote} onChange={(event) => setCancelNote(event.target.value)} maxLength={300} placeholder="Briefly explain the reason" className="mt-3 min-h-24 w-full rounded-xl border border-surface-border bg-surface-card p-3 text-sm" />}
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button disabled={cancelBusy || (cancelReason === 'other' && !cancelNote.trim())} onClick={submitCancellation}>{cancelBusy ? 'Submitting…' : 'Confirm cancellation'}</Button>
                  <Button variant="ghost" disabled={cancelBusy} onClick={() => setShowCancellation(false)}>Go back</Button>
                </div>
              </div>
            )}
            {cancelMessage && <Alert className="mt-4" tone={cancelMessage.toLowerCase().includes('successful') || cancelMessage.toLowerCase().includes('submitted') ? 'success' : 'error'} title="Cancellation">{cancelMessage}</Alert>}
          </>
        ) : (
          <p className="text-sm text-ink-muted">Cancellation is not available at this workflow stage.</p>
        )}
        {!demoUser && (directCancellation || requestCancellationEligible) && <p className="mt-3 text-xs text-ink-muted">Select the Demo Customer profile before confirming a cancellation.</p>}
      </Card>

      <div className="flex flex-wrap items-center gap-3">
        <Link to="/track">
          <Button variant="outline">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Track another order
          </Button>
        </Link>
        <Link to="/shop">
          <Button variant="ghost">Continue shopping</Button>
        </Link>
      </div>
    </div>
  );
}
