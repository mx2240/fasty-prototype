import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Pencil, Power, Printer } from 'lucide-react';
import { getAdminProduct, toggleAdminProduct } from '../../api/endpoints.js';
import { useApi } from '../../hooks/useApi.js';
import { useTheme } from '../../theme/ThemeProvider.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Card } from '../../components/ui/Card.jsx';
import { formatGhs } from '../../utils/cartMath.js';
import { productAvailability } from '../../admin/adminUtils.js';
import { ProductLabelPreview } from '../../components/labels/LabelPreview.jsx';

export function AdminProductDetailPage() {
  const { id } = useParams();
  const { demoToken } = useTheme();
  const [actionError, setActionError] = useState('');
  const productResult = useApi(() => getAdminProduct(id, demoToken), [id, demoToken]);

  if (productResult.isLoading) {
    return (
      <div className="flex items-center gap-2 text-sm text-ink-muted">
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-brand/25 border-t-brand" />
        Loading product…
      </div>
    );
  }

  if (productResult.error || !productResult.data) {
    return (
      <Alert tone="error" title="Product not available">
        {productResult.error || 'We could not find that product.'}
      </Alert>
    );
  }

  const product = productResult.data;
  const { available, status } = productAvailability(product);
  const toggleActive = async () => {
    setActionError('');
    try {
      await toggleAdminProduct(id, demoToken);
      await productResult.reload();
    } catch (err) {
      setActionError(err.message);
    }
  };

  const rows = [
    ['Category', product.category],
    ['Unit', product.unit],
    ['Price', formatGhs(Number(product.priceGhs) || 0)],
    ['Stock', String(product.stock ?? 0)],
    ['Reserved', String(product.reserved ?? 0)],
    ['Available', String(available)],
    ['Low-stock threshold', String(product.lowStockThreshold ?? 5)],
    ['SKU', product.sku || '—'],
    ['Barcode', product.barcode || '—'],
    ['Origin', product.origin || '—'],
    ['Image', product.image || '—'],
    ['Emoji', product.emoji || '—'],
    ['Accent', product.accent || '—']
  ];

  return (
    <div className="space-y-6">
      <Link to="/admin/products" className="inline-flex items-center gap-1.5 text-xs font-bold text-ink-muted hover:text-brand-dark">
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        Back to products
      </Link>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-ink">{product.name}</h1>
          <p className="mt-1.5 text-sm text-ink-muted">
            Product details from the admin catalogue.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => window.print()}>
            <Printer className="h-4 w-4" aria-hidden="true" />
            Print label
          </Button>
          <Link to={`/admin/products/${id}/edit`}>
            <Button variant="outline">
              <Pencil className="h-4 w-4" aria-hidden="true" />
              Edit
            </Button>
          </Link>
          <Button variant="outline" onClick={toggleActive}>
            <Power className="h-4 w-4" aria-hidden="true" />
            {product.isActive === false ? 'Activate' : 'Deactivate'}
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <Badge tone={status === 'in_stock' ? 'success' : status === 'low_stock' ? 'warning' : 'neutral'}>
          {status.replace('_', ' ')}
        </Badge>
        <Badge tone={product.isActive === false ? 'neutral' : 'success'}>
          {product.isActive === false ? 'Inactive' : 'Active'}
        </Badge>
      </div>

      {actionError && <Alert tone="error" title="Action failed">{actionError}</Alert>}

      <section className="label-preview-section">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-ink">Printable product label</h2>
            <p className="text-sm text-ink-muted">Preview uses the catalogue barcode and authoritative product price.</p>
          </div>
        </div>
        <ProductLabelPreview product={product} />
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-6">
          <h2 className="text-lg font-extrabold text-ink">Details</h2>
          <dl className="mt-4 space-y-2 text-sm">
            {rows.map(([label, value]) => (
              <div key={label} className="flex items-start justify-between gap-4 border-b border-surface-border pb-2 last:border-0">
                <dt className="text-ink-muted">{label}</dt>
                <dd className="max-w-[60%] text-right font-semibold text-ink">{value}</dd>
              </div>
            ))}
          </dl>
        </Card>
        <Card className="p-6">
          <h2 className="text-lg font-extrabold text-ink">Description</h2>
          <p className="mt-4 text-sm leading-relaxed text-ink-muted">
            {product.description || 'No description recorded for this sample product.'}
          </p>
        </Card>
      </div>
    </div>
  );
}
