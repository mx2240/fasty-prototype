import { NavLink, Link } from 'react-router-dom';
import { Boxes, ClipboardList, Clock3, LayoutDashboard, PackageCheck, PackageSearch, ShieldCheck, ShoppingBag } from 'lucide-react';
import { useTheme } from '../theme/ThemeProvider.jsx';

const links = [
  ['/warehouse', 'Overview', LayoutDashboard],
  ['/warehouse/incoming', 'Incoming orders', PackageSearch],
  ['/warehouse/picking', 'Picking', ClipboardList],
  ['/warehouse/packing', 'Packing', PackageCheck],
  ['/warehouse/dispatch', 'Ready for dispatch', ShoppingBag],
  ['/warehouse/inventory', 'Inventory', Boxes],
  ['/warehouse/activity', 'Activity history', Clock3]
];

export function WarehouseShell({ children }) {
  const { demoUser, isAdmin } = useTheme();
  return (
    <div className="flex min-h-screen bg-surface">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-surface-border bg-surface-card p-4 lg:block">
        <Link to="/warehouse" className="mb-8 block text-xl font-extrabold tracking-tight text-brand">FASTY <span className="text-xs font-bold tracking-normal text-ink-muted">WAREHOUSE</span></Link>
        <nav className="space-y-1">
          {links.map(([to, label, Icon]) => (
            <NavLink end={to === '/warehouse'} key={to} to={to} className={({ isActive }) => `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold ${isActive ? 'bg-brand-soft text-brand-dark' : 'text-ink-muted hover:bg-surface-alt'}`}>
              <Icon className="h-4 w-4" />{label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-8 rounded-2xl border border-brand/10 bg-brand-soft p-3 text-xs text-ink-muted">
          <b className="text-brand-dark">{demoUser?.name?.split(' (')[0]}</b><br />
          {isAdmin ? 'Admin access' : 'Warehouse staff'} · demo workspace
        </div>
      </aside>
      <main className="min-w-0 flex-1 lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-surface-border bg-surface-card/95 px-4 backdrop-blur sm:px-8">
          <div><p className="text-[11px] font-bold uppercase tracking-widest text-brand">Warehouse operations</p><h1 className="font-extrabold tracking-tight">FASTY fulfilment</h1></div>
          <div className="flex items-center gap-3 text-xs font-semibold text-ink-muted"><ShieldCheck className="h-4 w-4 text-brand" />{demoUser?.name?.split(' (')[0]}<Link className="rounded-lg border border-surface-border px-2.5 py-1.5 text-brand hover:border-brand" to="/">Storefront</Link></div>
        </header>
        <nav className="flex gap-1 overflow-x-auto border-b border-surface-border bg-surface-card px-3 py-2 lg:hidden">
          {links.map(([to, label]) => (
            <NavLink end={to === '/warehouse'} key={to} to={to} className={({ isActive }) => `whitespace-nowrap rounded-lg px-3 py-2 text-xs font-bold ${isActive ? 'bg-brand-soft text-brand-dark' : 'text-ink-muted'}`}>
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="p-4 sm:p-8">{children}</div>
      </main>
    </div>
  );
}
