import { useTheme } from '../theme/ThemeProvider.jsx';
import { AccessDenied } from '../admin/AccessDenied.jsx';
export function RequireWarehouse({ children }) {
  const { isLoading, demoUser, isAdmin } = useTheme();
  if (isLoading) return <div className="p-8 text-sm text-ink-muted"><span className="mb-3 block text-xl font-extrabold tracking-tight text-brand">FASTY prototype</span>Checking warehouse access…</div>;
  if (!demoUser || (!isAdmin && demoUser.role !== 'warehouse')) return <AccessDenied />;
  return children;
}
