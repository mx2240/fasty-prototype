import { Link } from 'react-router-dom';
import { Check, MapPin, Plus } from 'lucide-react';
import { MAX_QUANTITY_PER_ITEM } from '../../config/storefront.js';
import { useCart } from '../../context/CartContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { formatGhs } from '../../utils/cartMath.js';
import { Badge } from '../ui/Badge.jsx';
import { Button } from '../ui/Button.jsx';
import { Card } from '../ui/Card.jsx';
import { ProductVisual } from './ProductVisual.jsx';
import { QuantityStepper } from './QuantityStepper.jsx';

export function getProductPath(product) {
  return `/products/${encodeURIComponent(product.id || product.slug)}`;
}

export function ProductCard({ product, highlightLabel }) {
  const { addItem, setQuantity, getQuantity } = useCart();
  const { notify } = useToast();
  const inCart = getQuantity(product.id);
  const outOfStock = Number(product.stock) < 1;
  const maxQty = Math.min(MAX_QUANTITY_PER_ITEM, Number(product.stock) || 1);
  const productPath = getProductPath(product);

  const handleAdd = () => {
    const result = addItem(product, 1);
    if (result.reason === 'added') {
      notify(`${product.name} added to basket`, 'success');
    } else if (result.reason === 'limit') {
      notify(`Maximum sample stock reached for ${product.name}`, 'info');
    } else {
      notify(`${product.name} is currently unavailable`, 'error');
    }
  };

  return (
    <Card className="group flex flex-col overflow-hidden transition-all duration-200 hover:-translate-y-0.5 hover:border-brand/60 hover:shadow-card">
      <Link
        to={productPath}
        aria-label={`View details for ${product.name}`}
        className="relative block focus-visible:rounded-t-2xl"
      >
        <ProductVisual product={product} className="h-40 w-full" />
        <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
          {highlightLabel && <Badge tone="brand">{highlightLabel}</Badge>}
          {outOfStock ? (
            <Badge tone="warning">Out of stock</Badge>
          ) : Number(product.stock) <= 10 ? (
            <Badge tone="warning">Low stock</Badge>
          ) : null}
        </div>
      </Link>

      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-brand">
              {product.category}
            </p>
            <Link to={productPath} className="mt-1 block text-sm font-bold text-ink hover:text-brand-dark">
              {product.name}
            </Link>
          </div>
          <Badge tone="neutral" className="shrink-0 whitespace-nowrap">
            {product.unit}
          </Badge>
        </div>

        <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-ink-muted">
          {product.description}
        </p>

        <div className="mt-2.5 flex items-center gap-1 text-[11px] text-ink-muted">
          <MapPin className="h-3 w-3 text-brand" aria-hidden="true" />
          <span className="truncate">{product.origin}</span>
        </div>

        <div className="mt-auto flex items-end justify-between gap-2 border-t border-surface-border pt-3.5">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
              Sample price
            </p>
            <p className="text-lg font-extrabold tabular-nums text-brand-dark">
              {formatGhs(product.priceGhs)}
            </p>
            <p className="text-[11px] font-medium text-ink-muted">
              {outOfStock ? 'Unavailable' : `${product.stock} in sample stock`}
            </p>
          </div>

          {outOfStock ? (
            <Button size="sm" variant="outline" disabled>
              Unavailable
            </Button>
          ) : inCart > 0 ? (
            <div className="flex flex-col items-end gap-1">
              <span className="flex items-center gap-1 text-[11px] font-bold text-emerald-700">
                <Check className="h-3 w-3" aria-hidden="true" />
                In basket
              </span>
              <QuantityStepper
                value={inCart}
                max={maxQty}
                label={`${product.name} quantity`}
                onChange={(qty) => setQuantity(product.id, qty)}
              />
            </div>
          ) : (
            <Button size="sm" onClick={handleAdd} aria-label={`Add ${product.name} to basket`}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}
