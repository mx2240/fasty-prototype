import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowRight, CheckCircle2, MapPin, ShieldAlert } from 'lucide-react';
import { getOrder } from '../api/endpoints.js';
import { OrderDetails, OrderReference } from '../components/orders/OrderDetails.jsx';
import { Alert } from '../components/ui/Alert.jsx';
import { Badge } from '../components/ui/Badge.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card } from '../components/ui/Card.jsx';
import { Spinner } from '../components/ui/Spinner.jsx';
import { formatGhs } from '../utils/cartMath.js';
import { useTheme } from '../theme/ThemeProvider.jsx';
import { getFulfilmentLifecycle, getPaymentLifecycle } from '../utils/lifecycle.js';

export function OrderConfirmationPage() {
  const { orderNumber } = useParams();
  const { demoToken } = useTheme();
  const [order, setOrder] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    setError(null);
    getOrder(orderNumber, demoToken)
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
  }, [orderNumber, demoToken]);

  if (isLoading) {
    return (
      <div className="mx-auto flex max-w-3xl items-center gap-2 px-4 py-20 text-sm text-ink-muted">
        <Spinner label="Loading confirmation" /> Loading your demo order…
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <Alert tone="error" title="Order not found">
          {error || 'This demo order reference could not be found.'}
        </Alert>
        <Link to="/track" className="mt-5 inline-block">
          <Button variant="outline">Track another order</Button>
        </Link>
      </div>
    );
  }

  const fulfilment = getFulfilmentLifecycle(order);
  const paymentLifecycle = getPaymentLifecycle(order.payment);
  const paymentSuccessful = paymentLifecycle.outcome === 'success';
  const awaitingPayment = paymentLifecycle.outcome === 'pending';

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      <Card className="hero-glow overflow-hidden p-7 sm:p-10">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand text-brand-on shadow-card">
              <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
            </span>
            <Badge tone={fulfilment.tone === 'error' ? 'warning' : fulfilment.tone} className="mt-5">
              {fulfilment.label}
            </Badge>
            <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
              {paymentSuccessful
                ? 'Thank you — your simulated payment was successful.'
                : awaitingPayment
                  ? 'Your demo order is awaiting simulated payment.'
                  : 'Your demo order is not ready for fulfilment.'}
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-ink-muted">
              This is a simulated FASTY prototype order. No real payment or delivery is being processed.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <OrderReference orderNumber={order.orderNumber} />
              <Badge tone={paymentLifecycle.tone === 'error' ? 'warning' : paymentLifecycle.tone}>
                <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                {paymentLifecycle.label}
              </Badge>
            </div>
          </div>

          <div className="w-full max-w-xs rounded-2xl border border-surface-border bg-surface-card/90 p-5 shadow-soft">
            <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">Order total</p>
            <p className="mt-1 text-3xl font-extrabold tabular-nums text-brand-dark">
              {formatGhs(order.totalGhs)}
            </p>
            <p className="mt-2 flex items-center gap-1.5 text-xs text-ink-muted">
              <MapPin className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
              {order.fulfilmentMethod === 'pickup'
                ? 'Sample pickup (demo)'
                : `${order.deliveryArea} · sample delivery`}
            </p>
            <Link to={`/orders/${encodeURIComponent(order.orderNumber)}`} className="mt-4 block">
              <Button className="w-full" size="sm">
                View order details &amp; status
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </Link>
          </div>
        </div>
      </Card>

      <OrderDetails order={order} />

      <div className="flex flex-wrap items-center gap-3">
        <Link to={`/orders/${encodeURIComponent(order.orderNumber)}`}>
          <Button variant="outline">
            Track this demo order
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </Link>
        <Link to="/shop">
          <Button variant="ghost">Continue shopping</Button>
        </Link>
      </div>
    </div>
  );
}
