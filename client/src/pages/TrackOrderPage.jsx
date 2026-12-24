import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Clock3, PackageSearch, Search } from 'lucide-react';
import { Badge } from '../components/ui/Badge.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card } from '../components/ui/Card.jsx';
import { readRecentOrders } from '../utils/orderStorage.js';

export function TrackOrderPage() {
  const navigate = useNavigate();
  const [reference, setReference] = useState('');
  const [error, setError] = useState('');
  const recentOrders = readRecentOrders();

  const handleSubmit = (event) => {
    event.preventDefault();
    const value = reference.trim().toUpperCase();
    if (!/^FST-\d{8}-[A-F0-9]{6}$/.test(value)) {
      setError('Enter a demo order reference in the format FST-YYYYMMDD-XXXXXX.');
      return;
    }
    setError('');
    navigate(`/orders/${encodeURIComponent(value)}`);
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <Badge tone="brand">Demo order tracking</Badge>
      <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
        Track a FASTY demo order
      </h1>
      <p className="mt-2 text-sm text-ink-muted">
        Enter the unique reference generated at simulated checkout to view the order details and
        initial status. No real GPS tracking is used.
      </p>

      <Card className="mt-7 p-6 sm:p-8">
        <form onSubmit={handleSubmit} noValidate>
          <label htmlFor="order-reference" className="mb-2 block text-xs font-bold text-ink">
            Order reference
          </label>
          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
              <input
                id="order-reference"
                type="text"
                autoComplete="off"
                value={reference}
                onChange={(event) => {
                  setReference(event.target.value);
                  setError('');
                }}
                aria-invalid={Boolean(error)}
                aria-describedby={error ? 'order-reference-error' : 'order-reference-hint'}
                placeholder="FST-20261224-A1B2C3"
                className={`h-11 w-full rounded-xl border bg-surface-alt pl-10 pr-4 font-mono text-sm uppercase text-ink placeholder:text-ink-muted focus:bg-surface-card ${
                  error ? 'border-rose-400' : 'border-surface-border focus:border-brand'
                }`}
              />
            </div>
            <Button type="submit" size="md">
              View order
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
          {error ? (
            <p id="order-reference-error" role="alert" className="mt-2 text-xs font-semibold text-rose-700">
              {error}
            </p>
          ) : (
            <p id="order-reference-hint" className="mt-2 text-[11px] text-ink-muted">
              Example format: FST-YYYYMMDD-XXXXXX · references are created when you place a demo order.
            </p>
          )}
        </form>

        {recentOrders.length > 0 && (
          <div className="mt-7 border-t border-surface-border pt-5">
            <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
              Recent demo orders on this device
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {recentOrders.map((id) => (
                <Link
                  key={id}
                  to={`/orders/${encodeURIComponent(id)}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-surface-border bg-surface-alt px-3 py-1.5 font-mono text-xs font-bold text-brand-dark hover:border-brand"
                >
                  <PackageSearch className="h-3.5 w-3.5" aria-hidden="true" />
                  {id}
                </Link>
              ))}
            </div>
          </div>
        )}

        <div className="mt-6 flex items-start gap-2.5 rounded-xl border border-surface-border bg-brand-soft/60 p-4 text-xs text-ink-muted">
          <Clock3 className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
          <p>
            During this stage, orders start at <strong className="text-ink">Order placed</strong>.
            Status updates from admin, warehouse and rider dashboards will be added in later
            development stages.
          </p>
        </div>
      </Card>
    </div>
  );
}
