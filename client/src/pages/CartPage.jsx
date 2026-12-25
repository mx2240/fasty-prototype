import { Link } from 'react-router-dom';
import { ArrowRight, MapPin, ShieldAlert, ShoppingBag, Trash2, Truck } from 'lucide-react';
import { PromoCodeForm } from '../components/cart/PromoCodeForm.jsx';
import { ProductVisual } from '../components/catalog/ProductVisual.jsx';
import { QuantityStepper } from '../components/catalog/QuantityStepper.jsx';
import { Alert } from '../components/ui/Alert.jsx';
import { Badge } from '../components/ui/Badge.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card } from '../components/ui/Card.jsx';
import { Spinner } from '../components/ui/Spinner.jsx';
import { MAX_QUANTITY_PER_ITEM } from '../config/storefront.js';
import { useCart } from '../context/CartContext.jsx';
import { formatGhs } from '../utils/cartMath.js';

export function CartPage() {
  const {
    lines,
    rawItems,
    isCatalogLoading,
    deliveryFeeGhs,
    deliveryArea,
    subtotalGhs,
    totalGhs,
    missingProductIds,
    appliedPromo,
    setAppliedPromo,
    setQuantity,
    removeItem
  } = useCart();
  const discountGhs = appliedPromo?.discountAmountGhs || 0;

  const isEmpty = rawItems.length === 0;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Badge tone="brand">Prototype basket</Badge>
          <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
            Your basket
          </h1>
          <p className="mt-1.5 text-sm text-ink-muted">
            Saved on this device with localStorage · prices come from the sample catalogue API.
          </p>
        </div>
        <Link to="/shop">
          <Button variant="outline" size="sm">
            Continue shopping
          </Button>
        </Link>
      </div>

      {isEmpty ? (
        <Card className="mt-8 flex flex-col items-center px-6 py-16 text-center">
          <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-soft text-brand">
            <ShoppingBag className="h-8 w-8" aria-hidden="true" />
          </span>
          <h2 className="mt-5 text-xl font-extrabold text-ink">Your basket is empty</h2>
          <p className="mt-2 max-w-md text-sm text-ink-muted">
            Add a few items from the fictional Kumasi catalogue to try the simulated checkout flow.
          </p>
          <Link to="/shop" className="mt-6">
            <Button size="lg">
              Browse groceries
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </Link>
        </Card>
      ) : (
        <div className="mt-8 grid gap-6 lg:grid-cols-[1.5fr_1fr]">
          <div className="space-y-4">
            {isCatalogLoading && (
              <div className="flex items-center gap-2 rounded-xl border border-surface-border bg-surface-card px-4 py-3 text-sm text-ink-muted">
                <Spinner label="Syncing catalogue" /> Syncing sample catalogue prices…
              </div>
            )}

            {missingProductIds.length > 0 && (
              <Alert tone="error" title="Some items are no longer available">
                {missingProductIds.length} saved {missingProductIds.length === 1 ? 'item' : 'items'} could not
                be matched to the current sample catalogue and are excluded from the total. Remove them
                below to continue.
              </Alert>
            )}

            {lines.map(({ product, quantity, lineTotalGhs }) => {
              const maxQty = Math.min(MAX_QUANTITY_PER_ITEM, Number(product.stock) || 1);
              return (
                <Card key={product.id} className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
                  <Link
                    to={`/products/${encodeURIComponent(product.slug || product.id)}`}
                    className="shrink-0"
                    aria-label={`View ${product.name}`}
                  >
                    <ProductVisual product={product} size="sm" className="h-20 w-20" />
                  </Link>

                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-brand">
                      {product.category}
                    </p>
                    <Link
                      to={`/products/${encodeURIComponent(product.slug || product.id)}`}
                      className="mt-0.5 block text-sm font-bold text-ink hover:text-brand-dark"
                    >
                      {product.name}
                    </Link>
                    <p className="text-xs text-ink-muted">
                      {product.unit} · {formatGhs(product.priceGhs)} each
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-4 sm:flex-col sm:items-end">
                    <p className="text-base font-extrabold tabular-nums text-brand-dark">
                      {formatGhs(lineTotalGhs)}
                    </p>
                    <div className="flex items-center gap-2">
                      <QuantityStepper
                        value={quantity}
                        min={1}
                        max={maxQty}
                        label={`${product.name} quantity`}
                        onChange={(next) => setQuantity(product.id, next)}
                      />
                      <button
                        type="button"
                        onClick={() => removeItem(product.id)}
                        aria-label={`Remove ${product.name} from basket`}
                        className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </Card>
              );
            })}

            {missingProductIds.map((productId) => (
              <Card key={productId} className="flex items-center justify-between gap-4 p-4">
                <div>
                  <p className="text-sm font-bold text-ink">Unavailable sample item</p>
                  <p className="text-xs text-ink-muted">Reference: {productId}</p>
                </div>
                <Button variant="outline" size="sm" onClick={() => removeItem(productId)}>
                  Remove
                </Button>
              </Card>
            ))}

            <Link to="/shop" className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-dark hover:text-brand">
              <ArrowRight className="h-3.5 w-3.5 rotate-180" aria-hidden="true" />
              Add more groceries
            </Link>
          </div>

          <Card className="h-fit p-6 lg:sticky lg:top-28">
            <h2 className="text-lg font-extrabold text-ink">Order summary</h2>
            <p className="mt-1 text-xs text-ink-muted">Demo pricing in Ghana cedis (GHS)</p>

            <div className="mt-5 flex items-center gap-2 rounded-xl border border-surface-border bg-surface-alt px-3.5 py-2.5 text-xs">
              <MapPin className="h-4 w-4 text-brand" aria-hidden="true" />
              <span className="text-ink-muted">Sample area:</span>
              <strong className="text-ink">{deliveryArea}</strong>
            </div>

            <PromoCodeForm
              lines={lines}
              appliedPromo={appliedPromo}
              setAppliedPromo={setAppliedPromo}
            />

            <dl className="mt-5 space-y-3 text-sm">
              <div className="flex items-center justify-between">
                <dt className="text-ink-muted">Subtotal</dt>
                <dd className="font-bold tabular-nums text-ink">{formatGhs(subtotalGhs)}</dd>
              </div>
              {discountGhs > 0 && (
                <div className="flex items-center justify-between">
                  <dt className="text-ink-muted">Promo discount ({appliedPromo.code})</dt>
                  <dd className="font-bold tabular-nums text-emerald-700">-{formatGhs(discountGhs)}</dd>
                </div>
              )}
              <div className="flex items-center justify-between">
                <dt className="flex items-center gap-1.5 text-ink-muted">
                  <Truck className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
                  Delivery fee (demo value)
                </dt>
                <dd className="font-bold tabular-nums text-ink">{formatGhs(deliveryFeeGhs)}</dd>
              </div>
              <div className="border-t border-surface-border pt-3">
                <div className="flex items-center justify-between">
                  <dt className="font-extrabold text-ink">Estimated total</dt>
                  <dd className="text-xl font-extrabold tabular-nums text-brand-dark">
                    {formatGhs(Math.max(0, totalGhs - discountGhs))}
                  </dd>
                </div>
              </div>
            </dl>

            <p className="mt-3 text-xs text-ink-muted">
              Selecting pickup at checkout removes the demo delivery fee ({formatGhs(Math.max(0, subtotalGhs - discountGhs))} total).
            </p>

            <Link to="/checkout" className="mt-5 block">
              <Button size="lg" className="w-full" disabled={lines.length === 0}>
                Proceed to demo checkout
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </Link>

            <p className="mt-4 flex items-start gap-1.5 text-[11px] leading-relaxed text-ink-muted">
              <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" aria-hidden="true" />
              Prototype only. The fee shown is a labelled demo value; no real delivery or payment is arranged.
            </p>
          </Card>
        </div>
      )}
    </div>
  );
}
