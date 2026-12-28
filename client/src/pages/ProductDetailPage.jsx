import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  MapPin,
  Package,
  ShoppingBag,
  Sparkles
} from 'lucide-react';
import { getProductById, getProducts } from '../api/endpoints.js';
import { ProductCard } from '../components/catalog/ProductCard.jsx';
import { ProductVisual } from '../components/catalog/ProductVisual.jsx';
import { QuantityStepper } from '../components/catalog/QuantityStepper.jsx';
import { Alert } from '../components/ui/Alert.jsx';
import { Badge } from '../components/ui/Badge.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card } from '../components/ui/Card.jsx';
import { SectionHeading } from '../components/ui/SectionHeading.jsx';
import { Spinner } from '../components/ui/Spinner.jsx';
import { MAX_QUANTITY_PER_ITEM } from '../config/storefront.js';
import { useCart } from '../context/CartContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { formatGhs } from '../utils/cartMath.js';

export function ProductDetailPage() {
  const { id } = useParams();
  const { addItem } = useCart();
  const { notify } = useToast();
  const [product, setProduct] = useState(null);
  const [related, setRelated] = useState([]);
  const [quantity, setQuantity] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [addedNotice, setAddedNotice] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    setError(null);
    setQuantity(1);
    setAddedNotice(false);

    Promise.all([getProductById(id, controller.signal), getProducts({}, controller.signal)])
      .then(([detail, all]) => {
        if (controller.signal.aborted) return;
        const found = detail.data;
        setProduct(found);
        setRelated(
          (all.data || [])
            .filter((item) => item.id !== found.id && item.category === found.category)
            .slice(0, 4)
        );
      })
      .catch((err) => {
        if (err.name !== 'AbortError') setError(err.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });

    return () => controller.abort();
  }, [id]);

  const handleAdd = () => {
    const result = addItem(product, quantity);
    if (result.reason === 'added') {
      setAddedNotice(true);
      notify(`${quantity} × ${product.name} added to basket`, 'success');
    } else {
      notify(result.reason === 'limit'
        ? `Maximum sample stock reached for ${product.name}`
        : `${product.name} is unavailable`, 'info');
    }
  };

  if (isLoading) {
    return (
      <div className="mx-auto flex max-w-5xl items-center gap-2 px-4 py-20 text-sm text-ink-muted">
        <Spinner label="Loading product" /> Loading product details…
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16">
        <Alert tone="error" title="Product unavailable">
          {error || 'This sample product could not be found.'}
        </Alert>
        <Link to="/shop" className="mt-5 inline-block">
          <Button variant="outline">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to shop
          </Button>
        </Link>
      </div>
    );
  }

  const outOfStock = Number(product.stock) < 1;
  const maxQty = Math.min(MAX_QUANTITY_PER_ITEM, Number(product.stock) || 1);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <Link
        to="/shop"
        className="inline-flex items-center gap-1.5 text-xs font-bold text-ink-muted hover:text-brand-dark"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        Back to all groceries
      </Link>

      <div className="mt-5 grid gap-8 lg:grid-cols-2">
        <Card className="overflow-hidden">
          <ProductVisual product={product} size="lg" className="h-72 sm:h-96" />
        </Card>

        <div className="flex flex-col">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="brand">{product.category}</Badge>
            <Badge tone="neutral">{product.unit}</Badge>
            {outOfStock ? (
              <Badge tone="warning">Out of stock</Badge>
            ) : Number(product.stock) <= 10 ? (
              <Badge tone="warning">Low sample stock</Badge>
            ) : (
              <Badge tone="success">Available in sample stock</Badge>
            )}
          </div>

          <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
            {product.name}
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-ink-muted">{product.description}</p>

          <div className="mt-6 flex items-baseline gap-3">
            <p className="text-3xl font-extrabold tabular-nums text-brand-dark">
              {formatGhs(product.priceGhs)}
            </p>
            <span className="text-xs font-semibold text-ink-muted">Sample price · per {product.unit}</span>
          </div>

          <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-xs text-ink-muted">
            <span className="flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
              {product.origin}
            </span>
            <span className="flex items-center gap-1.5">
              <Package className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
              {outOfStock ? 'Unavailable' : `${product.stock} units in sample stock`}
            </span>
          </div>
          <p className="mt-3 text-xs text-ink-muted">
            Product barcode: <span className="font-mono font-bold text-ink">{product.barcode || 'Not assigned'}</span>
          </p>

          <Card className="mt-7 p-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">Quantity</p>
                <p className="mt-1 text-xs text-ink-muted">Maximum {maxQty} per demo order line</p>
              </div>
              <QuantityStepper
                value={quantity}
                min={1}
                max={maxQty}
                label={`${product.name} quantity`}
                size="md"
                onChange={setQuantity}
              />
            </div>

            <div className="mt-5 flex flex-col gap-3 border-t border-surface-border pt-5 sm:flex-row sm:items-center">
              <Button size="lg" onClick={handleAdd} disabled={outOfStock} className="flex-1">
                <ShoppingBag className="h-4 w-4" aria-hidden="true" />
                Add to basket · {formatGhs(Number(product.priceGhs) * quantity)}
              </Button>
              <Link to="/cart">
                <Button variant="outline" size="lg" className="w-full sm:w-auto">
                  View basket
                </Button>
              </Link>
            </div>

            {addedNotice && (
              <p role="status" className="mt-3 flex items-center gap-1.5 text-xs font-bold text-emerald-700">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                Added to your basket. Your basket count and totals are updated.
              </p>
            )}
          </Card>

          <p className="mt-4 flex items-center gap-1.5 text-xs text-ink-muted">
            <Sparkles className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
            Fictional sample product · no real inventory or delivery coverage
          </p>
        </div>
      </div>

      {related.length > 0 && (
        <section className="mt-14">
          <SectionHeading
            eyebrow="More from this aisle"
            title="You might also like"
            actionTo={`/shop?category=${encodeURIComponent(product.category)}`}
            actionLabel={`Shop ${product.category}`}
          />
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {related.map((item) => (
              <ProductCard key={item.id} product={item} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
