import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, LogOut, MapPin, Palette, ShieldCheck, UserRound } from 'lucide-react';
import { Badge } from '../components/ui/Badge.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card } from '../components/ui/Card.jsx';
import { useCart } from '../context/CartContext.jsx';
import { useTheme } from '../theme/ThemeProvider.jsx';
import { formatGhs } from '../utils/cartMath.js';
import { readRecentOrders } from '../utils/orderStorage.js';
import { getMyOrders } from '../api/endpoints.js';
import { Alert } from '../components/ui/Alert.jsx';
import { Spinner } from '../components/ui/Spinner.jsx';
import { normalizeApiError } from '../utils/apiErrors.js';
import { getFulfilmentLifecycle, getPaymentLifecycle } from '../utils/lifecycle.js';

export function AccountPage() {
  const { demoUser, demoUsers, demoToken, loginAs, logout, isAdmin, activePreset, visiblePreset } = useTheme();
  const { deliveryArea, subtotalGhs, rawItemCount } = useCart();
  const recentOrders = readRecentOrders();
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState(null);
  const [historyAttempt, setHistoryAttempt] = useState(0);

  useEffect(() => {
    if (!demoUser || demoUser.role !== 'customer') {
      setHistory([]);
      setHistoryError(null);
      setHistoryLoading(false);
      return;
    }

    let active = true;
    setHistoryLoading(true);
    setHistoryError(null);
    getMyOrders(demoToken)
      .then((payload) => {
        if (active) setHistory(Array.isArray(payload.data) ? payload.data : []);
      })
      .catch((error) => {
        if (active) setHistoryError(normalizeApiError(error));
      })
      .finally(() => {
        if (active) setHistoryLoading(false);
      });

    return () => { active = false; };
  }, [demoUser, demoToken, historyAttempt]);

  const handleRoleChange = async (event) => {
    const email = event.target.value;
    if (!email) await logout();
    else await loginAs(email);
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <Badge tone="brand">Demo profile</Badge>
      <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
        Account &amp; preferences
      </h1>
      <p className="mt-2 text-sm text-ink-muted">
        Simulated profile switching and local storefront preferences. No passwords, real accounts or
        personal information are used.
      </p>

      <div className="mt-7 grid gap-6 md:grid-cols-2">
        <Card className="p-6">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-soft text-brand">
              <UserRound className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-base font-extrabold text-ink">Simulated profile</h2>
              <p className="text-xs text-ink-muted">Role switcher from the foundation API</p>
            </div>
          </div>

          <div className="mt-5">
            <label htmlFor="account-profile" className="mb-1.5 block text-xs font-bold text-ink">
              Select a fictional demo profile
            </label>
            <select
              id="account-profile"
              value={demoUser?.email || ''}
              onChange={handleRoleChange}
              className="h-11 w-full rounded-xl border border-surface-border bg-surface-alt px-3 text-sm font-semibold text-ink focus:border-brand"
            >
              <option value="">No demo profile</option>
              {demoUsers.map((user) => (
                <option key={user.id} value={user.email}>
                  {user.role.toUpperCase()} · {user.name}
                </option>
              ))}
            </select>
          </div>

          {demoUser ? (
            <div className="mt-4 rounded-xl border border-surface-border bg-surface-alt p-4 text-xs">
              <div className="flex items-center justify-between gap-2">
                <p className="font-bold text-ink">{demoUser.name}</p>
                {isAdmin && <Badge tone="brand"><ShieldCheck className="h-3 w-3" aria-hidden="true" /> Admin</Badge>}
              </div>
              <p className="mt-1 text-ink-muted">{demoUser.role} · {demoUser.area}</p>
              <p className="mt-1 text-ink-muted">{demoUser.email}</p>
              <Button variant="outline" size="sm" className="mt-3" onClick={logout}>
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                Sign out of demo profile
              </Button>
            </div>
          ) : (
            <p className="mt-4 text-xs text-ink-muted">
              Selecting a profile is optional for demo checkout; checkout always requires fictional
              customer details entered manually.
            </p>
          )}
        </Card>

        <Card className="p-6">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-soft text-brand">
              <MapPin className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-base font-extrabold text-ink">Local preferences</h2>
              <p className="text-xs text-ink-muted">Saved in this browser only</p>
            </div>
          </div>

          <dl className="mt-5 space-y-3 text-xs">
            <div className="flex items-center justify-between rounded-xl border border-surface-border bg-surface-alt px-3.5 py-3">
              <dt className="text-ink-muted">Sample delivery area</dt>
              <dd className="font-bold text-ink">{deliveryArea}</dd>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-surface-border bg-surface-alt px-3.5 py-3">
              <dt className="text-ink-muted">Basket items</dt>
              <dd className="font-bold text-ink">{rawItemCount}</dd>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-surface-border bg-surface-alt px-3.5 py-3">
              <dt className="text-ink-muted">Basket subtotal</dt>
              <dd className="font-bold text-ink">{formatGhs(subtotalGhs)}</dd>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-surface-border bg-surface-alt px-3.5 py-3">
              <dt className="flex items-center gap-1.5 text-ink-muted">
                <Palette className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
                Active theme
              </dt>
              <dd className="font-bold text-ink">{visiblePreset?.name || activePreset?.name}</dd>
            </div>
          </dl>

          <div className="mt-5 flex flex-wrap gap-3">
            <Link to="/#theme-studio">
              <Button variant="outline" size="sm">
                Open Theme Studio
              </Button>
            </Link>
            <Link to="/track">
              <Button variant="ghost" size="sm">
                Track a demo order
              </Button>
            </Link>
          </div>
        </Card>
      </div>

      {demoUser?.role === 'customer' && (
        <Card className="mt-6 p-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-extrabold text-ink">Your order history</h2>
            <Button variant="ghost" size="sm" disabled={historyLoading} onClick={() => setHistoryAttempt((value) => value + 1)}>
              {historyLoading ? 'Refreshing…' : 'Refresh'}
            </Button>
          </div>

          {historyLoading && <div className="mt-4"><Spinner label="Loading your orders" /> Loading your orders…</div>}
          {historyError && (
            <Alert tone="error" title="Could not load order history" className="mt-4">
              {historyError}
            </Alert>
          )}
          {!historyLoading && !historyError && history.length === 0 && (
            <p className="mt-4 text-sm text-ink-muted">No orders are associated with this demo profile.</p>
          )}
          {!historyLoading && !historyError && history.length > 0 && (
            <div className="mt-4 divide-y divide-surface-border rounded-xl border border-surface-border">
              {history.map((order) => {
                const fulfilment = getFulfilmentLifecycle(order);
                const payment = getPaymentLifecycle(order.payment);
                return (
                  <Link key={order.orderNumber} to={`/orders/${encodeURIComponent(order.orderNumber)}`} className="block px-4 py-3 hover:bg-surface-alt">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-brand-dark">{order.orderNumber}</span>
                      <Badge tone={fulfilment.tone === 'error' ? 'warning' : fulfilment.tone}>{fulfilment.label}</Badge>
                    </div>
                    <p className="mt-1 text-xs text-ink-muted">{payment.label} · {formatGhs(order.totalGhs)}</p>
                  </Link>
                );
              })}
            </div>
          )}
        </Card>
      )}

      {recentOrders.length > 0 && (
        <Card className="mt-6 p-6">
          <h2 className="text-base font-extrabold text-ink">Recent demo order references</h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {recentOrders.map((id) => (
              <Link
                key={id}
                to={`/orders/${encodeURIComponent(id)}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-surface-border bg-surface-alt px-3 py-1.5 font-mono text-xs font-bold text-brand-dark hover:border-brand"
              >
                {id}
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </Link>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
