import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useLocation } from 'react-router-dom';
import { Package, Pencil, Plus, Search } from 'lucide-react';
import { getCategories, listAdminProducts, toggleAdminProduct } from '../../api/endpoints.js';
import { useApi } from '../../hooks/useApi.js';
import { useTheme } from '../../theme/ThemeProvider.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Card } from '../../components/ui/Card.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { formatGhs } from '../../utils/cartMath.js';
import { productAvailability } from '../../admin/adminUtils.js';

export function AdminProductsPage() {
  const { demoToken } = useTheme();
  const location = useLocation();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [actionError, setActionError] = useState('');
  const [busyId, setBusyId] = useState('');

  const categoriesResult = useApi(getCategories);
  const productsResult = useApi(
    () => listAdminProducts({ search, category }, demoToken),
    [search, category, demoToken]
  );

  const categories = categoriesResult.data || [];

  const toggleProduct = async (id) => {
    setActionError('');
    setBusyId(id);
    try {
      await toggleAdminProduct(id, demoToken);
      await productsResult.reload();
    } catch (err) {
      setActionError(err.message);
    } finally {
      setBusyId('');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-ink">Products</h1>
          <p className="mt-1.5 text-sm text-ink-muted">
            Manage the sample catalogue, including inactive products.
          </p>
        </div>
        <Link to="/admin/products/new">
          <Button>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add product
          </Button>
        </Link>
      </div>

      <div className="flex flex-col gap-3 rounded-2xl border border-surface-border bg-surface-card p-4 shadow-soft sm:flex-row sm:items-center">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
          <label htmlFor="admin-product-search" className="sr-only">Search products</label>
          <input
            id="admin-product-search"
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by name or category…"
            className="h-11 w-full rounded-xl border border-surface-border bg-surface-alt pl-10 pr-4 text-sm text-ink focus:border-brand focus:bg-surface-card sm:max-w-xs"
          />
        </div>
        <label htmlFor="admin-product-category" className="block text-xs font-bold uppercase tracking-wider text-ink-muted">
          Category
        </label>
        <select
          id="admin-product-category"
          value={category}
          onChange={(event) => setCategory(event.target.value)}
          className="h-11 rounded-xl border border-surface-border bg-surface-alt px-3 text-sm font-semibold text-ink focus:border-brand"
        >
          <option value="">All categories</option>
          {categories.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
      </div>

      {actionError && <Alert tone="error" title="Action failed">{actionError}</Alert>}
      {location.state?.saved && (
        <Alert tone="success" title="Product saved">
          {location.state.saved === 'created' ? 'The new product is now in the admin list.' : 'Your changes are saved.'}
        </Alert>
      )}

      {productsResult.isLoading ? (
        <div className="flex items-center gap-2 text-sm text-ink-muted">
          <Spinner label="Loading products" /> Loading products…
        </div>
      ) : productsResult.error ? (
        <Alert tone="error" title="Could not load products">
          {productsResult.error}
        </Alert>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs font-bold uppercase tracking-wider text-ink-muted">
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Unit</th>
                  <th className="px-4 py-3">Barcode</th>
                  <th className="px-4 py-3">Price</th>
                  <th className="px-4 py-3">Stock</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Active</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {(productsResult.data || []).map((product) => {
                  const { status } = productAvailability(product);
                  return (
                    <tr key={product.id} className="border-t border-surface-border">
                      <td className="px-4 py-3 font-semibold text-ink">{product.name}</td>
                      <td className="px-4 py-3 text-ink-muted">{product.category}</td>
                      <td className="px-4 py-3 text-ink-muted">{product.unit}</td>
                      <td className="px-4 py-3 font-mono text-xs text-ink-muted">{product.barcode || '—'}</td>
                      <td className="px-4 py-3 tabular-nums text-ink">{formatGhs(Number(product.priceGhs) || 0)}</td>
                      <td className="px-4 py-3 tabular-nums text-ink">{product.stock}</td>
                      <td className="px-4 py-3">
                        <Badge tone={status === 'in_stock' ? 'success' : status === 'low_stock' ? 'warning' : 'neutral'}>
                          {status.replace('_', ' ')}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={product.isActive === false ? 'neutral' : 'success'}>
                          {product.isActive === false ? 'Inactive' : 'Active'}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap justify-end gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busyId === product.id}
                            onClick={() => toggleProduct(product.id)}
                          >
                            {product.isActive === false ? 'Activate' : 'Deactivate'}
                          </Button>
                          <Link to={`/admin/products/${product.id}/edit`}>
                            <Button size="sm" variant="ghost">
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                              Edit
                            </Button>
                          </Link>
                          <Link to={`/admin/products/${product.id}`}>
                            <Button size="sm" variant="ghost">
                              View
                            </Button>
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {(productsResult.data || []).length === 0 && (
              <p className="px-4 py-8 text-center text-sm text-ink-muted">No products match the current filters.</p>
            )}
          </div>
        </Card>
      )}
    </div>
  );
}
