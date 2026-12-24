import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  MapPin,
  Menu,
  PackageSearch,
  Search,
  ShieldCheck,
  ShoppingBag,
  UserRound,
  X
} from 'lucide-react';
import { SAMPLE_DELIVERY_AREAS } from '../../config/storefront.js';
import { useCart } from '../../context/CartContext.jsx';
import { useTheme } from '../../theme/ThemeProvider.jsx';
import { Badge } from '../ui/Badge.jsx';
import { Button } from '../ui/Button.jsx';

const NAV_LINKS = [
  { to: '/shop', label: 'Shop groceries' },
  { to: '/#offers', label: 'Sample offers' },
  { to: '/track', label: 'Track order' }
];

export function Header() {
  const { demoUser, demoUsers, loginAs, logout, isAdmin } = useTheme();
  const { rawItemCount, deliveryArea, setDeliveryArea } = useCart();
  const [menuOpen, setMenuOpen] = useState(false);
  const [authError, setAuthError] = useState('');
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [search, setSearch] = useState(searchParams.get('search') || '');

  useEffect(() => {
    if (location.pathname === '/shop') {
      setSearch(searchParams.get('search') || '');
    }
    // Keep header search aligned with the shop URL query.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname, searchParams.get('search')]);

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname, location.hash]);

  const handleRoleChange = async (event) => {
    const email = event.target.value;
    if (!email) {
      await logout();
      return;
    }
    setAuthError('');
    try {
      await loginAs(email);
    } catch (err) {
      setAuthError(err.message);
    }
  };

  const handleSearch = (event) => {
    event.preventDefault();
    const term = search.trim();
    navigate(term ? `/shop?search=${encodeURIComponent(term)}` : '/shop');
    setMenuOpen(false);
  };

  const locationSelect = (id) => (
    <div className="flex items-center gap-2">
      <MapPin className="h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
      <div className="min-w-0">
        <label htmlFor={id} className="sr-only">
          Sample delivery area in Kumasi
        </label>
        <select
          id={id}
          value={deliveryArea}
          onChange={(event) => setDeliveryArea(event.target.value)}
          title="Sample Kumasi delivery areas only — live coverage is not configured"
          className="max-w-[165px] cursor-pointer truncate bg-transparent text-xs font-bold text-ink focus:outline-none"
        >
          {SAMPLE_DELIVERY_AREAS.map((area) => (
            <option key={area} value={area}>
              {area}
            </option>
          ))}
        </select>
        <p className="text-[10px] leading-tight text-ink-muted">Sample area · demo only</p>
      </div>
    </div>
  );

  const roleSelect = (id, className = '') => (
    <div>
      <label htmlFor={id} className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-ink-muted">
        Demo profile (no password)
      </label>
      <select
        id={id}
        value={demoUser?.email || ''}
        onChange={handleRoleChange}
        className={`h-9 rounded-lg border border-surface-border bg-surface-alt px-2.5 text-xs font-semibold text-ink focus:border-brand ${className}`}
      >
        <option value="">No demo profile</option>
        {demoUsers.map((user) => (
          <option key={user.id} value={user.email}>
            {user.role.toUpperCase()} · {user.name.split(' (')[0]}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <header className="sticky top-0 z-40 border-b border-surface-border bg-surface-card/95 backdrop-blur">
      {/* Compact prototype utility bar */}
      <div className="border-b border-surface-border bg-brand-soft/70">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-1.5 text-[11px] font-semibold text-ink-muted sm:px-6 lg:px-8">
          <span className="truncate">
            Kumasi launch prototype · fictional catalogue · simulated payments
          </span>
          <div className="hidden items-center gap-4 sm:flex">
            <Link to="/#theme-studio" className="hover:text-brand-dark">
              Theme Studio
            </Link>
            <Link to="/admin" className="hover:text-brand-dark">
              Admin
            </Link>
            <Link to="/warehouse" className="hover:text-brand-dark">
              Warehouse
            </Link>
            <Link to="/rider" className="hover:text-brand-dark">
              Rider
            </Link>
            <Link to="/#roadmap" className="hover:text-brand-dark">
              Roadmap
            </Link>
            {demoUser ? (
              <div className="flex items-center gap-1.5">
                {isAdmin && <Badge tone="brand"><ShieldCheck className="h-3 w-3" aria-hidden="true" />Admin</Badge>}
                <button type="button" onClick={logout} className="hover:text-brand-dark">
                  Sign out ({demoUser.name.split(' (')[0]})
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                {roleSelect('demo-profile')}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Main storefront bar */}
      <div className="mx-auto flex h-[72px] max-w-7xl items-center gap-3 px-4 sm:px-6 lg:px-8">
        <Link to="/" className="flex shrink-0 items-center gap-2.5" aria-label="FASTY home">
          <span className="brand-gradient flex h-10 w-10 items-center justify-center rounded-xl text-brand-on shadow-card">
            <ShoppingBag className="h-5 w-5" strokeWidth={2.4} aria-hidden="true" />
          </span>
          <span className="flex flex-col leading-none">
            <span className="text-xl font-extrabold tracking-tight text-brand">FASTY</span>
            <span className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-muted">
              Kumasi · Prototype
            </span>
          </span>
        </Link>

        <div className="hidden border-l border-surface-border pl-3 lg:block">
          {locationSelect('delivery-area-desktop')}
        </div>

        <form onSubmit={handleSearch} role="search" className="hidden min-w-0 flex-1 md:block">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
              aria-hidden="true"
            />
            <label htmlFor="header-search" className="sr-only">
              Search groceries
            </label>
            <input
              id="header-search"
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search fresh produce, staples, pantry…"
              className="h-11 w-full rounded-xl border border-surface-border bg-surface-alt pl-10 pr-4 text-sm text-ink placeholder:text-ink-muted focus:border-brand focus:bg-surface-card"
            />
          </div>
        </form>

        <nav aria-label="Main navigation" className="hidden items-center gap-1 lg:flex">
          {NAV_LINKS.map((link) =>
            link.to.startsWith('/#') ? (
              <Link
                key={link.to}
                to={link.to}
                className="rounded-lg px-3 py-2 text-sm font-semibold text-ink-muted transition-colors hover:bg-brand-soft hover:text-brand-dark"
              >
                {link.label}
              </Link>
            ) : (
              <NavLink
                key={link.to}
                to={link.to}
                className={({ isActive }) =>
                  `rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${
                    isActive
                      ? 'bg-brand-soft text-brand-dark'
                      : 'text-ink-muted hover:bg-brand-soft hover:text-brand-dark'
                  }`
                }
              >
                {link.label}
              </NavLink>
            )
          )}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          <Link
            to="/account"
            aria-label="Demo account and profile"
            className="flex h-10 items-center gap-2 rounded-xl border border-surface-border px-3 text-xs font-bold text-ink transition-colors hover:border-brand hover:text-brand-dark"
          >
            <UserRound className="h-4 w-4 text-brand" aria-hidden="true" />
            <span className="hidden sm:inline">{demoUser ? demoUser.name.split(' (')[0] : 'Account'}</span>
          </Link>

          <Link
            to="/cart"
            aria-label={`Shopping basket, ${rawItemCount} ${rawItemCount === 1 ? 'item' : 'items'}`}
            className="relative flex h-10 items-center gap-2 rounded-xl bg-brand-soft px-3 text-xs font-bold text-brand-dark transition-colors hover:bg-brand/15"
          >
            <ShoppingBag className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Basket</span>
            <span className="flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-brand px-1.5 text-[11px] font-extrabold text-brand-on tabular-nums">
              {rawItemCount}
            </span>
          </Link>

          <Button
            variant="outline"
            size="sm"
            className="h-10 w-10 px-0 lg:hidden"
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
            aria-label="Toggle navigation menu"
          >
            {menuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </Button>
        </div>
      </div>

      {authError && (
        <p role="alert" className="border-t border-rose-200 bg-rose-50 px-4 py-2 text-center text-xs text-rose-700">
          {authError}
        </p>
      )}

      {menuOpen && (
        <div className="border-t border-surface-border bg-surface-card px-4 py-4 lg:hidden">
          <form onSubmit={handleSearch} role="search" className="mb-4 md:hidden">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
              <label htmlFor="mobile-search" className="sr-only">Search groceries</label>
              <input
                id="mobile-search"
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search groceries…"
                className="h-11 w-full rounded-xl border border-surface-border bg-surface-alt pl-10 pr-4 text-sm text-ink"
              />
            </div>
          </form>

          <div className="mb-4 rounded-xl border border-surface-border bg-surface-alt px-3 py-2.5 lg:hidden">
            {locationSelect('delivery-area-mobile')}
          </div>

          <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
            {NAV_LINKS.map((link) => (
              <Link
                key={link.to}
                to={link.to}
                onClick={() => setMenuOpen(false)}
                className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-semibold text-ink hover:bg-brand-soft"
              >
                {link.to === '/track' && <PackageSearch className="h-4 w-4 text-brand" aria-hidden="true" />}
                {link.label}
              </Link>
            ))}
            <Link to="/#theme-studio" onClick={() => setMenuOpen(false)} className="rounded-lg px-3 py-2.5 text-sm font-semibold text-ink hover:bg-brand-soft">
              Theme Studio
            </Link>
            <Link to="/account" onClick={() => setMenuOpen(false)} className="rounded-lg px-3 py-2.5 text-sm font-semibold text-ink hover:bg-brand-soft">
              Demo account
            </Link>
          </nav>

          <div className="mt-3 flex flex-col gap-3 border-t border-surface-border pt-3 sm:hidden">
            {roleSelect('demo-profile-mobile', 'w-full')}
            {demoUser && (
              <Button variant="ghost" size="sm" onClick={logout} className="justify-start">
                Sign out of demo profile
              </Button>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
