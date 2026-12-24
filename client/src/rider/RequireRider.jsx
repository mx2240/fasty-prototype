import { useTheme } from '../theme/ThemeProvider.jsx';
import { AccessDenied } from '../admin/AccessDenied.jsx';
export function RequireRider({ children }) {
  const { isLoading, demoUser } = useTheme();
  if (isLoading) return <div className="p-8 text-sm text-ink-muted">Checking rider access…</div>;
  if (!demoUser || demoUser.role !== 'rider') return <AccessDenied />;
  return children;
}
