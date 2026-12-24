import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Clock, PackageSearch, ShieldAlert } from 'lucide-react';
import { getOrder } from '../api/endpoints.js';
import { OrderDetails, OrderReference } from '../components/orders/OrderDetails.jsx';
import { Alert } from '../components/ui/Alert.jsx';
import { Badge } from '../components/ui/Badge.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card } from '../components/ui/Card.jsx';
import { SectionHeading } from '../components/ui/SectionHeading.jsx';
import { Spinner } from '../components/ui/Spinner.jsx';
import { ORDER_STAGES } from '../config/storefront.js';

export function OrderTrackingPage() {
  const { orderNumber } = useParams();
  const [order, setOrder] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    setError(null);
    getOrder(orderNumber)
      .then((payload) => {
        if (!controller.signal.aborted) setOrder(payload.data);
      })
      .catch((err) => {
        if (err.name !== 'AbortError') setError(err.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });
    return () => controller.abort();
  }, [orderNumber]);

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

  const currentIndex = Math.max(
    0,
    ORDER_STAGES.findIndex((stage) => stage.id === order.status)
  );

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
          eyebrow="Workflow placeholder"
          title="Delivery journey"
          description="Shows the initial status recorded by the API. Future admin, warehouse and rider dashboards will update later stages."
        />

        <ol className="mt-7 space-y-0">
          {ORDER_STAGES.map((stage, index) => {
            const reached = index <= currentIndex;
            const current = index === currentIndex;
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
                  {index < ORDER_STAGES.length - 1 && (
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

      <OrderDetails order={order} />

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
