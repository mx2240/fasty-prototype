import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Pencil, Plus, Power, Tags } from 'lucide-react';
import { listPromotions, updatePromotion } from '../../api/endpoints.js';
import { useApi } from '../../hooks/useApi.js';
import { useTheme } from '../../theme/ThemeProvider.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Card } from '../../components/ui/Card.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';

const DISCOUNT_TYPE_LABELS = {
  fixed: 'Fixed amount',
  percentage: 'Percentage',
  coupon: 'Coupon'
};

export function AdminPromotionsPage() {
  const { demoToken } = useTheme();
  const [actionError, setActionError] = useState('');
  const [pendingIds, setPendingIds] = useState([]);
  const promotionsResult = useApi(() => listPromotions(demoToken), [demoToken]);

  const toggle = async (id, currentIsActive) => {
    if (pendingIds.includes(id)) return;
    setPendingIds((current) => [...current, id]);
    setActionError('');
    try {
      await updatePromotion(id, { isActive: !currentIsActive }, demoToken);
      await promotionsResult.reload();
    } catch (err) {
      setActionError(err.message);
    } finally {
      setPendingIds((current) => current.filter((item) => item !== id));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-ink">Promotions</h1>
          <p className="mt-1.5 text-sm text-ink-muted">
            Create and manage sample promotional campaigns.
          </p>
        </div>
        <Link to="/admin/promotions/new">
          <Button>
            <Plus className="h-4 w-4" aria-hidden="true" />
            New promotion
          </Button>
        </Link>
      </div>

      {actionError && <Alert tone="error" title="Action failed">{actionError}</Alert>}

      {promotionsResult.isLoading ? (
        <div className="flex items-center gap-2 text-sm text-ink-muted">
          <Spinner label="Loading promotions" /> Loading promotions…
        </div>
      ) : promotionsResult.error ? (
        <Alert tone="error" title="Could not load promotions">
          {promotionsResult.error}
        </Alert>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs font-bold uppercase tracking-wider text-ink-muted">
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Title</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Value</th>
                  <th className="px-4 py-3">Min order</th>
                  <th className="px-4 py-3">Eligible</th>
                  <th className="px-4 py-3">Dates</th>
                  <th className="px-4 py-3">Active</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {(promotionsResult.data || []).map((promotion) => (
                  <tr key={promotion.id} className="border-t border-surface-border">
                    <td className="px-4 py-3 font-mono text-xs font-bold text-ink">{promotion.code || '—'}</td>
                    <td className="px-4 py-3 font-semibold text-ink">{promotion.title}</td>
                    <td className="px-4 py-3 text-ink-muted">{DISCOUNT_TYPE_LABELS[promotion.discountType] || promotion.discountType}</td>
                    <td className="px-4 py-3 tabular-nums text-ink">
                      {promotion.discountType === 'percentage' ? `${promotion.value}%` : promotion.value ? `GHS ${promotion.value}` : '—'}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-ink">{promotion.minOrderValueGhs ? formatMoney(promotion.minOrderValueGhs) : '—'}</td>
                    <td className="px-4 py-3 text-ink-muted">
                      {(promotion.productIds || []).length} products · {(promotion.categories || []).length} categories
                    </td>
                    <td className="px-4 py-3 text-ink-muted">
                      {(promotion.startDate || '').slice(0, 10)} → {(promotion.endDate || '').slice(0, 10)}
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={promotion.isActive ? 'success' : 'neutral'}>{promotion.isActive ? 'Active' : 'Inactive'}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap justify-end gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={pendingIds.includes(promotion.id)}
                          onClick={() => toggle(promotion.id, promotion.isActive === true)}
                        >
                          <Power className="h-3.5 w-3.5" aria-hidden="true" />
                          {promotion.isActive ? 'Deactivate' : 'Activate'}
                        </Button>
                        <Link to={`/admin/promotions/${promotion.id}/edit`}>
                          <Button size="sm" variant="ghost">
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            Edit
                          </Button>
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {(promotionsResult.data || []).length === 0 && (
              <p className="px-4 py-8 text-center text-sm text-ink-muted">No promotions found.</p>
            )}
          </div>
        </Card>
      )}
    </div>
  );
}

function formatMoney(value) {
  return `GHS ${Number(value || 0).toFixed(2)}`;
}
