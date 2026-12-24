import { useEffect, useState } from 'react';
import { useTheme } from '../../theme/ThemeProvider.jsx';
import { listAdminInventory, adjustInventory, listInventoryMovements } from '../../api/endpoints.js';
import { useApi } from '../../hooks/useApi.js';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Card } from '../../components/ui/Card.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { Search } from 'lucide-react';
import { productAvailability } from '../../admin/adminUtils.js';

export function AdminInventoryPage() {
  const { demoToken } = useTheme();
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [quantity, setQuantity] = useState('');
  const [reason, setReason] = useState('');
  const [actionError, setActionError] = useState('');

  const inventoryResult = useApi(
    () => listAdminInventory({ search }, demoToken),
    [search, demoToken]
  );

  const inventory = Array.isArray(inventoryResult.data) ? inventoryResult.data : [];
  const [movements, setMovements] = useState(null);

  useEffect(() => {
    if (!selectedId || !demoToken) {
      setMovements(null);
      return;
    }
    let cancelled = false;
    listInventoryMovements(selectedId, demoToken)
      .then((payload) => {
        if (!cancelled) setMovements(payload.data || []);
      })
      .catch(() => {
        if (!cancelled) setMovements(null);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId, demoToken]);

  const adjust = async (event) => {
    event.preventDefault();
    setActionError('');
    const parsedQuantity = Number(quantity);
    if (!Number.isFinite(parsedQuantity)) {
      setActionError('Enter a whole number quantity (negative values allowed).');
      return;
    }
    if (!reason.trim()) {
      setActionError('Enter a reason for the adjustment.');
      return;
    }
    try {
      await adjustInventory(
        selectedId,
        { quantity: parsedQuantity, reason: reason.trim() },
        demoToken
      );
      setQuantity('');
      setReason('');
      await inventoryResult.reload();
    } catch (err) {
      setActionError(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight text-ink">Inventory</h1>
        <p className="mt-1.5 text-sm text-ink-muted">
          Available stock is derived from stock minus reserved units.
        </p>
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
        <label htmlFor="admin-inventory-search" className="sr-only">Search inventory</label>
        <input
          id="admin-inventory-search"
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search products…"
          className="h-11 w-full rounded-xl border border-surface-border bg-surface-alt pl-10 pr-4 text-sm text-ink focus:border-brand focus:bg-surface-card sm:max-w-xs"
        />
      </div>

      {actionError && <Alert tone="error" title="Adjustment failed">{actionError}</Alert>}

      {inventoryResult.isLoading ? (
        <div className="flex items-center gap-2 text-sm text-ink-muted">
          <Spinner label="Loading inventory" /> Loading inventory…
        </div>
      ) : inventoryResult.error ? (
        <Alert tone="error" title="Could not load inventory">
          {inventoryResult.error}
        </Alert>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs font-bold uppercase tracking-wider text-ink-muted">
                    <th className="px-4 py-3">Product</th>
                    <th className="px-4 py-3">Available</th>
                    <th className="px-4 py-3">Reserved</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Threshold</th>
                  </tr>
                </thead>
                <tbody>
                  {inventory.map((item) => {
                    const { status } = productAvailability(item);
                    return (
                      <tr key={item.id} className="border-t border-surface-border">
                        <td className="px-4 py-3 font-semibold text-ink">{item.name}</td>
                        <td className="px-4 py-3 tabular-nums text-ink">{item.available}</td>
                        <td className="px-4 py-3 tabular-nums text-ink">{item.reserved}</td>
                        <td className="px-4 py-3">
                          <Badge tone={status === 'in_stock' ? 'success' : status === 'low_stock' ? 'warning' : 'neutral'}>
                            {status.replace('_', ' ')}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-ink-muted">{item.lowStockThreshold ?? 5}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {inventory.length === 0 && (
                <p className="px-4 py-8 text-center text-sm text-ink-muted">No inventory records match the search.</p>
              )}
            </div>
          </Card>

          <div className="space-y-6">
            <Card className="p-6">
              <h2 className="text-lg font-extrabold text-ink">Adjust stock</h2>
              <form onSubmit={adjust} className="mt-4 space-y-3">
                <label htmlFor="inventory-product" className="block text-xs font-bold text-ink">
                  Product
                </label>
                <select
                  id="inventory-product"
                  value={selectedId}
                  onChange={(event) => setSelectedId(event.target.value)}
                  className="h-11 w-full rounded-xl border border-surface-border bg-surface-alt px-3 text-sm font-semibold text-ink focus:border-brand"
                >
                  <option value="">Select a product…</option>
                  {inventory.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
                <div>
                  <label htmlFor="inventory-quantity" className="mb-1.5 block text-xs font-bold text-ink">
                    Quantity (negative allowed)
                  </label>
                  <input
                    id="inventory-quantity"
                    type="number"
                    value={quantity}
                    onChange={(event) => setQuantity(event.target.value)}
                    placeholder="e.g. 10 or -5"
                    className="h-11 w-full rounded-xl border border-surface-border bg-surface-alt px-3 text-sm font-semibold text-ink focus:border-brand focus:bg-surface-card"
                  />
                </div>
                <div>
                  <label htmlFor="inventory-reason" className="mb-1.5 block text-xs font-bold text-ink">
                    Reason
                  </label>
                  <input
                    id="inventory-reason"
                    type="text"
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                    placeholder="e.g. Found in storage"
                    className="h-11 w-full rounded-xl border border-surface-border bg-surface-alt px-3 text-sm font-semibold text-ink focus:border-brand focus:bg-surface-card"
                  />
                </div>
                <Button type="submit" disabled={!selectedId}>
                  Apply adjustment
                </Button>
              </form>
            </Card>

            <Card className="p-6">
              <h2 className="text-lg font-extrabold text-ink">Movements</h2>
              {!selectedId ? (
                <p className="mt-4 text-sm text-ink-muted">Select a product to see its movements.</p>
              ) : movements === null ? (
                <p className="mt-4 text-sm text-ink-muted">Loading movements…</p>
              ) : movements.length === 0 ? (
                <p className="mt-4 text-sm text-ink-muted">No movements recorded for this product.</p>
              ) : (
                <ul className="mt-4 space-y-2 text-sm">
                  {movements.map((movement) => (
                    <li key={movement.id} className="rounded-xl border border-surface-border bg-surface-alt p-3">
                      <p className="font-semibold text-ink">
                        {movement.type === 'restock' ? 'Restock' : 'Adjustment'} · {movement.delta > 0 ? '+' : ''}
                        {movement.delta}
                      </p>
                      <p className="mt-1 text-xs text-ink-muted">{movement.reason || '—'}</p>
                      {movement.note && <p className="mt-1 text-xs text-ink-muted">{movement.note}</p>}
                      <p className="mt-1 text-[11px] text-ink-muted">{movement.createdAt || ''}</p>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
