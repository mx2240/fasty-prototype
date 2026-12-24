import { Link } from 'react-router-dom';
import { Info, Mail, MapPin, Phone, ShieldAlert, ShoppingBag } from 'lucide-react';

export function Footer() {
  return (
    <footer className="mt-16 border-t border-surface-border bg-surface-alt">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 text-xs text-ink-muted sm:grid-cols-2 sm:px-6 lg:grid-cols-4 lg:px-8">
        <div className="space-y-3">
          <Link to="/" className="flex items-center gap-2.5" aria-label="FASTY home">
            <span className="brand-gradient flex h-9 w-9 items-center justify-center rounded-xl text-brand-on">
              <ShoppingBag className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="text-lg font-extrabold text-brand">FASTY</span>
          </Link>
          <p className="leading-relaxed">
            A next-generation grocery commerce prototype for Kumasi, Ghana. Sample catalogue,
            simulated payments, and an evolving delivery workflow.
          </p>
          <p className="flex items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
            Sample locations in Kumasi · no live coverage configured
          </p>
        </div>

        <div>
          <h2 className="text-xs font-extrabold uppercase tracking-wider text-ink">Explore</h2>
          <ul className="mt-3 space-y-2">
            <li><Link to="/shop" className="hover:text-brand-dark">All groceries</Link></li>
            <li><Link to="/shop?category=Fresh+Produce" className="hover:text-brand-dark">Fresh produce</Link></li>
            <li><Link to="/shop?category=Staples" className="hover:text-brand-dark">Staples</Link></li>
            <li><Link to="/#offers" className="hover:text-brand-dark">Sample offers</Link></li>
            <li><Link to="/cart" className="hover:text-brand-dark">Shopping basket</Link></li>
          </ul>
        </div>

        <div>
          <h2 className="text-xs font-extrabold uppercase tracking-wider text-ink">Service information</h2>
          <ul className="mt-3 space-y-2">
            <li><Link to="/track" className="hover:text-brand-dark">Track a demo order</Link></li>
            <li><Link to="/account" className="hover:text-brand-dark">Demo account &amp; profile</Link></li>
            <li><Link to="/#theme-studio" className="hover:text-brand-dark">Theme Studio</Link></li>
            <li>Sample delivery fee: <strong className="text-ink">GHS 12.00</strong> (demo)</li>
            <li>Pickup option available (demo, no fee)</li>
          </ul>
        </div>

        <div>
          <h2 className="text-xs font-extrabold uppercase tracking-wider text-ink">Contact placeholders</h2>
          <ul className="mt-3 space-y-2">
            <li className="flex items-center gap-1.5"><Mail className="h-3.5 w-3.5 text-brand" aria-hidden="true" /> Support email: not configured</li>
            <li className="flex items-center gap-1.5"><Phone className="h-3.5 w-3.5 text-brand" aria-hidden="true" /> Support phone: not configured</li>
            <li className="flex items-center gap-1.5"><Info className="h-3.5 w-3.5 text-brand" aria-hidden="true" /> No business address published</li>
          </ul>
        </div>
      </div>

      <div className="border-t border-surface-border">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-4 text-[11px] font-medium text-ink-muted sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <p>© FASTY prototype · Evaluation build only</p>
          <p className="flex items-center gap-1.5">
            <ShieldAlert className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
            Fictional products and customers · simulated payments · no real transactions
          </p>
        </div>
      </div>
    </footer>
  );
}
