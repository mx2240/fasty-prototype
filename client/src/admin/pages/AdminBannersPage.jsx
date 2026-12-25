import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Pencil, Plus, Power } from 'lucide-react';
import { listBanners, updateBanner } from '../../api/endpoints.js';
import { useApi } from '../../hooks/useApi.js';
import { useTheme } from '../../theme/ThemeProvider.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Card } from '../../components/ui/Card.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';

export function AdminBannersPage() {
  const { demoToken } = useTheme();
  const [actionError, setActionError] = useState('');
  const [pendingIds, setPendingIds] = useState([]);
  const bannersResult = useApi(() => listBanners(demoToken), [demoToken]);

  const toggle = async (id, currentIsActive) => {
    if (pendingIds.includes(id)) return;
    setPendingIds((current) => [...current, id]);
    setActionError('');
    try {
      // Explicit target state avoids double-toggling if a request is retried.
      await updateBanner(id, { isActive: !currentIsActive }, demoToken);
      await bannersResult.reload();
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
          <h1 className="text-3xl font-extrabold tracking-tight text-ink">Banners</h1>
          <p className="mt-1.5 text-sm text-ink-muted">
            Sample promotional banners for the storefront.
          </p>
        </div>
        <Link to="/admin/banners/new">
          <Button>
            <Plus className="h-4 w-4" aria-hidden="true" />
            New banner
          </Button>
        </Link>
      </div>

      {actionError && <Alert tone="error" title="Action failed">{actionError}</Alert>}

      {bannersResult.isLoading ? (
        <div className="flex items-center gap-2 text-sm text-ink-muted">
          <Spinner label="Loading banners" /> Loading banners…
        </div>
      ) : bannersResult.error ? (
        <Alert tone="error" title="Could not load banners">
          {bannersResult.error}
        </Alert>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs font-bold uppercase tracking-wider text-ink-muted">
                  <th className="px-4 py-3">Title</th>
                  <th className="px-4 py-3">Description</th>
                  <th className="px-4 py-3">Image</th>
                  <th className="px-4 py-3">CTA</th>
                  <th className="px-4 py-3">Destination</th>
                  <th className="px-4 py-3">Dates</th>
                  <th className="px-4 py-3">Active</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {(bannersResult.data || []).map((banner) => (
                  <tr key={banner.id} className="border-t border-surface-border">
                    <td className="px-4 py-3 font-semibold text-ink">{banner.title}</td>
                    <td className="px-4 py-3 text-ink-muted">{banner.description || '—'}</td>
                    <td className="px-4 py-3 text-ink-muted">{banner.image || '—'}</td>
                    <td className="px-4 py-3 text-ink-muted">{banner.ctaText || '—'}</td>
                    <td className="px-4 py-3 text-ink-muted">{banner.destination || '—'}</td>
                    <td className="px-4 py-3 text-ink-muted">
                      {(banner.startDate || '').slice(0, 10)} → {(banner.endDate || '').slice(0, 10)}
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={banner.isActive ? 'success' : 'neutral'}>{banner.isActive ? 'Active' : 'Inactive'}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap justify-end gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={pendingIds.includes(banner.id)}
                          onClick={() => toggle(banner.id, banner.isActive === true)}
                        >
                          <Power className="h-3.5 w-3.5" aria-hidden="true" />
                          {banner.isActive ? 'Deactivate' : 'Activate'}
                        </Button>
                        <Link to={`/admin/banners/${banner.id}/edit`}>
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
            {(bannersResult.data || []).length === 0 && (
              <p className="px-4 py-8 text-center text-sm text-ink-muted">No banners found.</p>
            )}
          </div>
        </Card>
      )}
    </div>
  );
}
