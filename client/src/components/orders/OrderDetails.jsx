import { useState } from 'react';
import { Check, Copy, MapPin, ShieldAlert, Truck, UserRound } from 'lucide-react';
import { getFulfilmentLifecycle, getPaymentLifecycle } from '../../utils/lifecycle.js';
import { formatGhs } from '../../utils/cartMath.js';
import { Badge } from '../ui/Badge.jsx';
import { Card } from '../ui/Card.jsx';

export function OrderReference({ orderNumber }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(orderNumber);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard may be unavailable; the reference remains selectable.
    }
  };

  return (
    <div className="inline-flex items-center gap-2 rounded-xl border border-brand/25 bg-brand-soft px-4 py-2.5">
      <span className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">Reference</span>
      <code className="text-sm font-extrabold tracking-wide text-brand-dark">{orderNumber}</code>
      <button
        type="button"
        onClick={copy}
        aria-label="Copy order reference"
        className="rounded-md p-1 text-brand-dark hover:bg-brand/15"
      >
        {copied ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
      </button>
    </div>
  );
}

export function OrderStatusBadge({ status, order }) {
  const lifecycle = getFulfilmentLifecycle(order || { status });
  return <Badge tone={lifecycle.tone === 'error' ? 'warning' : lifecycle.tone}>{lifecycle.label}</Badge>;
}

export function OrderDetails({ order }) {
  const paymentLifecycle = getPaymentLifecycle(order.payment);
  return (
    <div className="grid gap-6 lg:grid-cols-[1.35fr_1fr]">
      <Card className="p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-extrabold text-ink">Ordered items</h2>
          <OrderStatusBadge status={order.status} order={order} />
        </div>

        <ul className="mt-5 divide-y divide-surface-border">
          {(order.items || []).map((item) => (
            <li key={item.productId} className="flex items-center justify-between gap-3 py-3.5 text-sm">
              <div className="min-w-0">
                <p className="font-bold text-ink">{item.name}</p>
                <p className="text-xs text-ink-muted">
                  {item.quantity} × {formatGhs(item.unitPriceGhs)}
                  {item.unit ? ` · ${item.unit}` : ''}
                </p>
              </div>
              <p className="shrink-0 font-extrabold tabular-nums text-ink">
                {formatGhs(item.lineTotalGhs ?? item.unitPriceGhs * item.quantity)}
              </p>
            </li>
          ))}
        </ul>

        <dl className="mt-4 space-y-3 border-t border-surface-border pt-4 text-sm">
          <div className="flex items-center justify-between">
            <dt className="text-ink-muted">Subtotal</dt>
            <dd className="font-bold tabular-nums text-ink">{formatGhs(order.subtotalGhs)}</dd>
          </div>
          {Number(order.discountGhs) > 0 && (
            <div className="flex items-center justify-between">
              <dt className="text-ink-muted">
                Promo discount{order.promotion?.code ? ` (${order.promotion.code})` : ''}
              </dt>
              <dd className="font-bold tabular-nums text-emerald-700">-{formatGhs(order.discountGhs)}</dd>
            </div>
          )}
          <div className="flex items-center justify-between">
            <dt className="text-ink-muted">Delivery fee (demo)</dt>
            <dd className="font-bold tabular-nums text-ink">{formatGhs(order.deliveryFeeGhs)}</dd>
          </div>
          <div className="flex items-center justify-between border-t border-surface-border pt-3">
            <dt className="font-extrabold text-ink">Total</dt>
            <dd className="text-2xl font-extrabold tabular-nums text-brand-dark">
              {formatGhs(order.totalGhs)}
            </dd>
          </div>
        </dl>
      </Card>

      <div className="space-y-6">
        <Card className="p-6">
          <h2 className="text-lg font-extrabold text-ink">Fulfilment &amp; payment</h2>
          <dl className="mt-4 space-y-3 text-xs">
            <div className="flex items-start gap-2.5">
              <UserRound className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
              <div>
                <dt className="font-bold text-ink">Sample customer</dt>
                <dd className="text-ink-muted">{order.customerName} · {order.customerPhone}</dd>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <Truck className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
              <div>
                <dt className="font-bold text-ink">
                  {order.fulfilmentMethod === 'pickup' ? 'Sample pickup' : 'Sample delivery'}
                </dt>
                <dd className="text-ink-muted">
                  {order.fulfilmentMethod === 'pickup'
                    ? 'Adum, Kumasi (placeholder — not a real collection point)'
                    : `${order.deliveryArea} · ${order.deliveryAddress}`}
                </dd>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
              <div>
                <dt className="font-bold text-ink">Payment</dt>
                <dd className="text-ink-muted">
                  <Badge tone={paymentLifecycle.tone === 'error' ? 'warning' : paymentLifecycle.tone} className="mt-1">
                    <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                    {paymentLifecycle.label}
                  </Badge>
                </dd>
                <dd className="mt-1 text-ink-muted">
                  Method: {order.payment?.method || 'simulated'} · Ref: {order.payment?.reference || 'SIM-DEMO'}
                </dd>
              </div>
            </div>
            {order.notes && (
              <div>
                <dt className="font-bold text-ink">Notes</dt>
                <dd className="mt-0.5 text-ink-muted">{order.notes}</dd>
              </div>
            )}
          </dl>
        </Card>

        <Card className="p-5 text-xs text-ink-muted">
          <p className="font-bold text-ink">Prototype record</p>
          <p className="mt-1 leading-relaxed">
            Stored using the FASTY sample order repository with simulated payment fields. No real
            transaction, customer record or delivery has been created.
          </p>
        </Card>
      </div>
    </div>
  );
}
