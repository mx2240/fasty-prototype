import { useTheme } from '../theme/ThemeProvider.jsx';
import { AccessDenied } from '../admin/AccessDenied.jsx';
export function RequireRider({ children }) {
  const { isLoading, demoUser } = useTheme();
  if (isLoading) return <div className="p-8 text-sm text-ink-muted"><span className="mb-3 block text-xl font-extrabold tracking-tight text-brand">FASTY prototype</span>Checking rider access…</div>;
  if (!demoUser || demoUser.role !== 'rider') return <AccessDenied />;
  return children;
}
