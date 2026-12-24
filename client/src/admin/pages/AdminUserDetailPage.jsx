import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Power } from 'lucide-react';
import { getAdminUser, updateUser } from '../../api/endpoints.js';
import { useApi } from '../../hooks/useApi.js';
import { useTheme } from '../../theme/ThemeProvider.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Card } from '../../components/ui/Card.jsx';

export function AdminUserDetailPage() {
  const { id } = useParams();
  const { demoToken } = useTheme();
  const userResult = useApi(() => getAdminUser(id, demoToken), [id, demoToken]);
  const [actionError, setActionError] = useState('');

  if (userResult.isLoading) {
    return (
      <div className="flex items-center gap-2 text-sm text-ink-muted">
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-brand/25 border-t-brand" />
        Loading user…
      </div>
    );
  }

  if (userResult.error || !userResult.data) {
    return (
      <Alert tone="error" title="User not available">
        {userResult.error || 'We could not find that user.'}
      </Alert>
    );
  }

  const user = userResult.data;

  const toggleActive = async () => {
    setActionError('');
    try {
      await updateUser(id, { isActive: user.isActive !== false }, demoToken);
      await userResult.reload();
    } catch (err) {
      setActionError(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <Link to="/admin/users" className="inline-flex items-center gap-1.5 text-xs font-bold text-ink-muted hover:text-brand-dark">
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        Back to users
      </Link>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-ink">{user.name}</h1>
          <p className="mt-1.5 text-sm text-ink-muted">Demo account details.</p>
        </div>
        <div className="flex gap-2">
          <Badge tone={user.role === 'admin' ? 'brand' : 'neutral'}>{user.role}</Badge>
          <Badge tone={user.isActive === false ? 'neutral' : 'success'}>
            {user.isActive === false ? 'Inactive' : 'Active'}
          </Badge>
          <Button variant="outline" onClick={toggleActive}>
            <Power className="h-4 w-4" aria-hidden="true" />
            {user.isActive === false ? 'Activate' : 'Deactivate'}
          </Button>
        </div>
      </div>

      {actionError && <Alert tone="error" title="Action failed">{actionError}</Alert>}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-6">
          <h2 className="text-lg font-extrabold text-ink">Account information</h2>
          <dl className="mt-4 space-y-2 text-sm">
            <div className="flex justify-between gap-4 border-b border-surface-border pb-2">
              <dt className="text-ink-muted">Name</dt>
              <dd className="text-right font-semibold text-ink">{user.name}</dd>
            </div>
            <div className="flex justify-between gap-4 border-b border-surface-border pb-2">
              <dt className="text-ink-muted">Email</dt>
              <dd className="text-right font-semibold text-ink">{user.email}</dd>
            </div>
            <div className="flex justify-between gap-4 border-b border-surface-border pb-2">
              <dt className="text-ink-muted">Role</dt>
              <dd className="text-right font-semibold text-ink">{user.role}</dd>
            </div>
            <div className="flex justify-between gap-4 border-b border-surface-border pb-2">
              <dt className="text-ink-muted">Area</dt>
              <dd className="text-right font-semibold text-ink">{user.area || '—'}</dd>
            </div>
            <div className="flex justify-between gap-4 border-b border-surface-border pb-2">
              <dt className="text-ink-muted">Phone</dt>
              <dd className="text-right font-semibold text-ink">{user.phone || '—'}</dd>
            </div>
          </dl>
        </Card>
        <Card className="p-6">
          <h2 className="text-lg font-extrabold text-ink">Access</h2>
          <p className="mt-4 text-sm text-ink-muted">
            Only an administrator can manage other demo accounts.
          </p>
          <p className="mt-2 text-sm text-ink-muted">
            This is a simulated account list for the prototype only.
          </p>
        </Card>
      </div>
    </div>
  );
}
