import { useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import {
  Boxes,
  ClipboardList,
  Image as ImageIcon,
  PanelsTopLeft,
  LayoutDashboard,
  Menu,
  Package,
  Settings,
  ShieldCheck,
  Store,
  Truck,
  Tags,
  Users,
  X
} from 'lucide-react';
import { Badge } from '../components/ui/Badge.jsx';
import { useTheme } from '../theme/ThemeProvider.jsx';

const NAV_ITEMS = [
  { to: '/admin', label: 'Overview', icon: LayoutDashboard },
  { to: '/admin/products', label: 'Products', icon: Package },
  { to: '/admin/inventory', label: 'Inventory', icon: Boxes },
  { to: '/admin/orders', label: 'Orders', icon: ClipboardList },
  { to: '/admin/promotions', label: 'Promotions', icon: Tags },
  { to: '/admin/banners', label: 'Banners', icon: ImageIcon },
  { to: '/admin/hero', label: 'Homepage Hero', icon: PanelsTopLeft },
  { to: '/admin/users', label: 'Users', icon: Users },
  { to: '/admin/settings', label: 'Settings', icon: Settings }
  ,{ to: '/admin/deliveries', label: 'Delivery oversight', icon: Truck }
];

export function AdminShell({ children }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { isAdmin, demoUser } = useTheme();

  return (
    <div className="flex min-h-screen bg-surface">
      <aside
        className={`fixed inset-y-0 left-0 z-30 w-64 shrink-0 border-r border-surface-border bg-surface-card p-4 transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
        aria-label="Admin navigation"
      >
        <div className="mb-6">
          <p className="text-xl font-extrabold tracking-tight text-brand">FASTY</p>
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-muted">
            Prototype
          </p>
        </div>
        <nav className="space-y-1">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors ${
                  isActive
                    ? 'bg-brand-soft text-brand-dark'
                    : 'text-ink-muted hover:bg-brand-soft hover:text-brand-dark'
                }`
              }
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              {label}
            </NavLink>
          ))}
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-surface-border bg-surface-card px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen((open) => !open)}
              className="rounded-xl border border-surface-border p-2 text-ink hover:border-brand hover:text-brand-dark lg:hidden"
              aria-label="Toggle admin navigation"
              aria-expanded={sidebarOpen}
            >
              {sidebarOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
            <Link to="/" className="text-xl font-extrabold tracking-tight text-brand">
              FASTY
            </Link>
            <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-muted">
              Prototype
            </span>
          </div>
          <div className="flex items-center gap-3">
            {isAdmin && <Badge tone="brand"><ShieldCheck className="h-3 w-3" aria-hidden="true" />Admin</Badge>}
            {demoUser && (
              <span className="hidden text-xs font-semibold text-ink-muted sm:inline">
                {demoUser.name.split(' (')[0]}
              </span>
            )}
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-xl border border-surface-border px-3 py-2 text-xs font-bold text-ink transition-colors hover:border-brand hover:text-brand-dark"
            >
              <Store className="h-3.5 w-3.5" aria-hidden="true" />
              Storefront
            </Link>
          </div>
        </header>
        <main className="flex-1 p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
