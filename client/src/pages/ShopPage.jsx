import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { RotateCcw, Search, SlidersHorizontal } from 'lucide-react';
import { getCategories, getProducts } from '../api/endpoints.js';
import { ProductCard } from '../components/catalog/ProductCard.jsx';
import { Alert } from '../components/ui/Alert.jsx';
import { Badge } from '../components/ui/Badge.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card } from '../components/ui/Card.jsx';
import { Spinner } from '../components/ui/Spinner.jsx';
import { useApi } from '../hooks/useApi.js';

const SORTS = [
  { id: 'featured', label: 'Featured' },
  { id: 'price-asc', label: 'Price: low to high' },
  { id: 'price-desc', label: 'Price: high to low' },
  { id: 'name-asc', label: 'Name: A to Z' }
];

export function ShopPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const category = searchParams.get('category') || '';
  const search = searchParams.get('search') || '';
  const [searchInput, setSearchInput] = useState(search);
  const [sort, setSort] = useState('featured');
  const [products, setProducts] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const categories = useApi(getCategories);

  useEffect(() => {
    setSearchInput(search);
  }, [search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      const trimmed = searchInput.trim();
      if (trimmed === search) return;
      const next = new URLSearchParams(searchParams);
      if (trimmed) next.set('search', trimmed);
      else next.delete('search');
      setSearchParams(next, { replace: true });
    }, 250);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput, search]);

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    setError(null);

    getProducts({ category, search }, controller.signal)
      .then((payload) => setProducts(payload.data || []))
      .catch((err) => {
        if (err.name !== 'AbortError') setError(err.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });

    return () => controller.abort();
  }, [category, search, attempt]);

  const sortedProducts = useMemo(() => {
    const list = [...products];
    if (sort === 'price-asc') list.sort((a, b) => Number(a.priceGhs) - Number(b.priceGhs));
    if (sort === 'price-desc') list.sort((a, b) => Number(b.priceGhs) - Number(a.priceGhs));
    if (sort === 'name-asc') list.sort((a, b) => a.name.localeCompare(b.name));
    return list;
  }, [products, sort]);

  const updateCategory = (nextCategory) => {
    const next = new URLSearchParams(searchParams);
    if (nextCategory) next.set('category', nextCategory);
    else next.delete('category');
    setSearchParams(next);
  };

  const resetFilters = () => {
    setSearchInput('');
    setSort('featured');
    setSearchParams({});
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Badge tone="brand">Sample catalogue · GHS</Badge>
          <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
            Shop groceries
          </h1>
          <p className="mt-1.5 text-sm text-ink-muted">
            Browse all 12 fictional Kumasi products from the FASTY prototype API.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-ink-muted">
          <SlidersHorizontal className="h-4 w-4 text-brand" aria-hidden="true" />
          <label htmlFor="shop-sort" className="sr-only">Sort products</label>
          <select
            id="shop-sort"
            value={sort}
            onChange={(event) => setSort(event.target.value)}
            className="h-10 rounded-xl border border-surface-border bg-surface-card px-3 text-xs font-semibold text-ink focus:border-brand"
          >
            {SORTS.map((option) => (
              <option key={option.id} value={option.id}>{option.label}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Filters */}
      <div className="mt-7 flex flex-col gap-4 rounded-2xl border border-surface-border bg-surface-card p-4 shadow-soft">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
          <label htmlFor="shop-search" className="sr-only">Search products by name</label>
          <input
            id="shop-search"
            type="search"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Search by product name or category…"
            className="h-11 w-full rounded-xl border border-surface-border bg-surface-alt pl-10 pr-4 text-sm text-ink placeholder:text-ink-muted focus:border-brand focus:bg-surface-card"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter by category">
          <button
            type="button"
            onClick={() => updateCategory('')}
            aria-pressed={!category}
            className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              !category
                ? 'border-brand bg-brand text-brand-on'
                : 'border-surface-border bg-surface-card text-ink-muted hover:border-brand hover:text-brand'
            }`}
          >
            All aisles
          </button>
          {(categories.data || []).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => updateCategory(item)}
              aria-pressed={category.toLowerCase() === item.toLowerCase()}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                category.toLowerCase() === item.toLowerCase()
                  ? 'border-brand bg-brand text-brand-on'
                  : 'border-surface-border bg-surface-card text-ink-muted hover:border-brand hover:text-brand'
              }`}
            >
              {item}
            </button>
          ))}
        </div>
      </div>

      {/* Results */}
      <div className="mt-6 flex items-center justify-between text-xs font-semibold text-ink-muted">
        <span>
          {isLoading
            ? 'Loading products…'
            : `${sortedProducts.length} ${sortedProducts.length === 1 ? 'product' : 'products'} found`}
          {category ? ` in ${category}` : ''}
          {search ? ` for “${search}”` : ''}
        </span>
        {(category || search) && (
          <button type="button" onClick={resetFilters} className="font-bold text-brand-dark hover:text-brand">
            Clear filters
          </button>
        )}
      </div>

      {error && (
        <Alert tone="error" title="Could not load products" className="mt-4">
          {error}
          <div className="mt-2">
            <Button size="sm" variant="outline" onClick={() => setAttempt((n) => n + 1)}>
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Try again
            </Button>
          </div>
        </Alert>
      )}

      {isLoading ? (
        <div className="mt-6 flex items-center gap-2 text-sm text-ink-muted">
          <Spinner label="Loading products" /> Loading sample groceries…
        </div>
      ) : !error && sortedProducts.length === 0 ? (
        <Card className="mt-6 flex flex-col items-center p-12 text-center">
          <span className="text-4xl" aria-hidden="true">🧺</span>
          <h2 className="mt-4 text-lg font-extrabold text-ink">No matching sample products</h2>
          <p className="mt-1.5 text-sm text-ink-muted">
            Try a different search term or clear the category filter.
          </p>
          <Button variant="outline" size="sm" className="mt-5" onClick={resetFilters}>
            Reset filters
          </Button>
        </Card>
      ) : (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {sortedProducts.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      )}
    </div>
  );
}
