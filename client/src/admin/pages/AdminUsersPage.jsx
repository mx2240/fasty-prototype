import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Power, Search } from 'lucide-react';
import { listAdminUsers, updateUser } from '../../api/endpoints.js';
import { useApi } from '../../hooks/useApi.js';
import { useTheme } from '../../theme/ThemeProvider.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Card } from '../../components/ui/Card.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';

const ROLES = ['admin', 'customer', 'warehouse', 'rider'];

export function AdminUsersPage() {
  const { demoToken } = useTheme();
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [actionError, setActionError] = useState('');

  const usersResult = useApi(
    () => listAdminUsers(demoToken),
    [demoToken]
  );
  const users = Array.isArray(usersResult.data) ? usersResult.data : [];

  const filtered = users.filter((user) => {
    if (search) {
      const term = search.trim().toLowerCase();
      if (
        !user.name?.toLowerCase().includes(term) &&
        !user.email?.toLowerCase().includes(term)
      ) {
        return false;
      }
    }
    if (role && user.role !== role) return false;
    return true;
  });

  const toggleActive = async (id, isActive) => {
    setActionError('');
    try {
      await updateUser(id, { isActive }, demoToken);
      await usersResult.reload();
    } catch (err) {
      setActionError(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight text-ink">Users</h1>
        <p className="mt-1.5 text-sm text-ink-muted">
          Demo accounts with role and activation controls.
        </p>
      </div>

      <div className="flex flex-col gap-3 rounded-2xl border border-surface-border bg-surface-card p-4 shadow-soft sm:flex-row sm:items-center">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
          <label htmlFor="admin-user-search" className="sr-only">Search users</label>
          <input
            id="admin-user-search"
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by name or email…"
            className="h-11 w-full rounded-xl border border-surface-border bg-surface-alt pl-10 pr-4 text-sm text-ink focus:border-brand focus:bg-surface-card sm:max-w-xs"
          />
        </div>
        <label htmlFor="admin-user-role" className="block text-xs font-bold uppercase tracking-wider text-ink-muted">
          Role
        </label>
        <select
          id="admin-user-role"
          value={role}
          onChange={(event) => setRole(event.target.value)}
          className="h-11 rounded-xl border border-surface-border bg-surface-alt px-3 text-sm font-semibold text-ink focus:border-brand"
        >
          <option value="">All roles</option>
          {ROLES.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      </div>

      {actionError && <Alert tone="error" title="Action failed">{actionError}</Alert>}

      {usersResult.isLoading ? (
        <div className="flex items-center gap-2 text-sm text-ink-muted">
          <Spinner label="Loading users" /> Loading users…
        </div>
      ) : usersResult.error ? (
        <Alert tone="error" title="Could not load users">
          {usersResult.error}
        </Alert>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs font-bold uppercase tracking-wider text-ink-muted">
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Area</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3">Active</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((user) => (
                  <tr key={user.id} className="border-t border-surface-border">
                    <td className="px-4 py-3 font-semibold text-ink">{user.name}</td>
                    <td className="px-4 py-3 text-ink-muted">{user.email}</td>
                    <td className="px-4 py-3">
                      <Badge tone={user.role === 'admin' ? 'brand' : 'neutral'}>{user.role}</Badge>
                    </td>
                    <td className="px-4 py-3 text-ink-muted">{user.area || '—'}</td>
                    <td className="px-4 py-3 text-ink-muted">{user.phone || '—'}</td>
                    <td className="px-4 py-3">
                      <Badge tone={user.isActive === false ? 'neutral' : 'success'}>
                        {user.isActive === false ? 'Inactive' : 'Active'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap justify-end gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => toggleActive(user.id, user.isActive !== false)}
                        >
                          <Power className="h-3.5 w-3.5" aria-hidden="true" />
                          {user.isActive === false ? 'Activate' : 'Deactivate'}
                        </Button>
                        <Link to={`/admin/users/${user.id}`}>
                          <Button size="sm" variant="ghost">
                            View
                          </Button>
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filtered.length === 0 && (
              <p className="px-4 py-8 text-center text-sm text-ink-muted">No users match the current filters.</p>
            )}
          </div>
        </Card>
      )}
    </div>
  );
}
