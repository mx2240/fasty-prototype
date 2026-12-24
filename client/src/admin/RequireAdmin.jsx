import { Spinner } from '../components/ui/Spinner.jsx';
import { useTheme } from '../theme/ThemeProvider.jsx';
import { AccessDenied } from './AccessDenied.jsx';

export function RequireAdmin({ children }) {
  const { isLoading, isAdmin, demoUser } = useTheme();

  if (isLoading) {
    return (
      <div className="rounded-2xl border border-surface-border bg-surface-card p-6 text-sm text-ink-muted">
        <p className="mb-3 text-xl font-extrabold tracking-tight text-brand">FASTY prototype</p>
        <div className="flex items-center gap-2">
        <Spinner label="Checking admin access" /> Checking admin access…
        </div>
      </div>
    );
  }

  if (!isAdmin || !demoUser) {
    return <AccessDenied />;
  }

  return children;
}
