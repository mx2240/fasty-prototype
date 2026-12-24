import {
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Clock3,
  PackageCheck,
  Search,
  ShoppingBag,
  Sparkles,
  Truck,
  Warehouse,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { STOREFRONT_IMAGE_ASSETS } from '../config/storefront.js';

const categories = [
  ['Fresh produce', 'Fruit, vegetables and market favourites', '🥬', '/shop?category=Fresh+Produce'],
  ['Rice & grains', 'Staples for everyday meals', '🍚', '/shop?category=Staples'],
  ['Pantry groceries', 'Cooking essentials and family favourites', '🫙', '/shop?category=Pantry'],
  ['Household essentials', 'Useful items for the home', '🧼', '/shop?category=Household']
];

const steps = [
  { icon: Search, title: 'Browse groceries', text: 'Explore a focused catalogue of fictional Kumasi grocery essentials.' },
  { icon: ShoppingBag, title: 'Place an order', text: 'Build a basket and complete a clearly labelled simulated checkout.' },
  { icon: Warehouse, title: 'Warehouse prepares it', text: 'See picking, packing, bagging and dispatch handover in one workflow.' },
  { icon: Truck, title: 'Rider delivers it', text: 'Follow assignment, bag verification, delivery and customer tracking.' }
];

const features = [
  ['Convenient ordering', 'A simple storefront, basket and checkout journey designed for a quick demo.', ShoppingBag],
  ['Fresh everyday essentials', 'Produce, staples, pantry, beverages and household sample categories.', Sparkles],
  ['Order tracking', 'A shared order timeline that follows the fulfilment journey through completion.', Clock3],
  ['Organized fulfilment', 'Warehouse queues, inventory reservations and activity history stay connected.', ClipboardList],
  ['Delivery coordination', 'Admin assignment and rider verification complete the simulated delivery loop.', PackageCheck]
];

export function LandingPage() {
  return (
    <div className="min-h-screen overflow-hidden bg-white text-ink">
      <header className="sticky top-0 z-40 border-b border-brand/10 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link to="/" className="flex items-center gap-2.5" aria-label="FASTY landing page">
            <span className="brand-gradient flex h-9 w-9 items-center justify-center rounded-xl text-brand-on shadow-card">
              <ShoppingBag className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <span className="text-xl font-extrabold tracking-tight text-brand">FASTY</span>
          </Link>
          <nav className="hidden items-center gap-7 text-sm font-semibold text-ink-muted md:flex" aria-label="Public navigation">
            <a href="#how-it-works" className="transition-colors hover:text-brand-dark">How it works</a>
            <a href="#features" className="transition-colors hover:text-brand-dark">Features</a>
            <a href="#categories" className="transition-colors hover:text-brand-dark">Categories</a>
            <Link to="/demo" className="transition-colors hover:text-brand-dark">Explore demo</Link>
          </nav>
          <Link
            to="/demo"
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-3.5 py-2 text-xs font-extrabold text-brand-on shadow-soft transition hover:-translate-y-0.5 hover:bg-brand-dark sm:px-4 sm:text-sm"
          >
            Explore demo <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </header>

      <main>
        <section className="relative overflow-hidden bg-brand-soft">
          <div className="absolute -left-24 top-12 h-72 w-72 rounded-full bg-brand/10 blur-3xl" aria-hidden="true" />
          <div className="absolute -right-24 bottom-0 h-96 w-96 rounded-full bg-brand-accent/10 blur-3xl" aria-hidden="true" />
          <div className="relative mx-auto grid max-w-7xl items-center gap-10 px-4 py-14 sm:px-6 sm:py-20 lg:grid-cols-[0.92fr_1.08fr] lg:px-8 lg:py-24">
            <div className="animate-rise">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-brand/20 bg-white/75 px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-wider text-brand-dark">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" /> FASTY prototype demonstration platform
              </span>
              <h1 className="mt-5 max-w-xl text-4xl font-extrabold leading-[1.04] tracking-tight text-ink sm:text-5xl lg:text-6xl">
                Groceries that move at <span className="text-brand">FASTY speed.</span>
              </h1>
              <p className="mt-5 max-w-lg text-base leading-relaxed text-ink-muted sm:text-lg">
                A modern grocery delivery experience for exploring the customer journey and the
                operational workflow behind every basket.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link to="/demo" className="inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-3 text-sm font-extrabold text-brand-on shadow-card transition hover:-translate-y-0.5 hover:bg-brand-dark">
                  Explore the demo <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <a href="#how-it-works" className="inline-flex items-center gap-2 rounded-xl border border-brand/25 bg-white px-5 py-3 text-sm font-extrabold text-brand-dark transition hover:border-brand">
                  How FASTY works
                </a>
              </div>
              <p className="mt-6 text-xs font-semibold text-ink-muted">
                Fictional Kumasi catalogue · simulated payments · no live delivery coverage
              </p>
            </div>
            <div className="relative">
              <div className="absolute -inset-4 rounded-[2rem] bg-white/50 blur-xl" aria-hidden="true" />
              <div className="relative overflow-hidden rounded-[2rem] border-8 border-white bg-white shadow-card">
                <img
                  src={STOREFRONT_IMAGE_ASSETS.hero}
                  alt="Grocery basket prepared for a FASTY demo order"
                  className="h-[330px] w-full object-cover sm:h-[430px]"
                />
                <div className="absolute inset-x-4 bottom-4 flex items-center justify-between gap-3 rounded-2xl border border-white/70 bg-white/90 p-3 shadow-card backdrop-blur">
                  <div>
                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-brand">Demo order flow</p>
                    <p className="mt-1 text-sm font-bold text-ink">From basket to doorstep</p>
                  </div>
                  <CheckCircle2 className="h-7 w-7 shrink-0 text-emerald-500" aria-hidden="true" />
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="how-it-works" className="scroll-mt-24 bg-white">
          <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
            <SectionIntro eyebrow="The FASTY flow" title="One connected journey, four clear steps." text="The public experience begins with a basket and connects to the operational workspaces behind it." />
            <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {steps.map(({ icon: Icon, title, text }, index) => (
                <div key={title} className="relative rounded-2xl border border-surface-border bg-surface-card p-5">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-soft text-brand">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="absolute right-5 top-5 text-xs font-extrabold text-brand/50">0{index + 1}</span>
                  <h3 className="mt-5 text-sm font-extrabold text-ink">{title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-ink-muted">{text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="features" className="scroll-mt-24 bg-surface py-16 sm:py-20">
          <div className="mx-auto grid max-w-7xl gap-12 px-4 sm:px-6 lg:grid-cols-[0.8fr_1.2fr] lg:px-8">
            <div>
              <SectionIntro eyebrow="Built for clarity" title="A polished storefront with an operational backbone." text="Explore the customer experience first, then switch demo profiles to see how FASTY teams coordinate the order." />
              <Link to="/demo" className="mt-7 inline-flex items-center gap-2 text-sm font-extrabold text-brand-dark hover:text-brand">
                Open the customer demo <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {features.map(([title, text, Icon]) => (
                <div key={title} className="rounded-2xl border border-surface-border bg-surface-card p-5">
                  <Icon className="h-5 w-5 text-brand" aria-hidden="true" />
                  <h3 className="mt-4 text-sm font-extrabold text-ink">{title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-ink-muted">{text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="categories" className="scroll-mt-24 bg-white">
          <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
            <SectionIntro eyebrow="Explore the catalogue" title="Everyday categories, thoughtfully presented." text="The demo catalogue uses fictional products and sample Kumasi sourcing labels." />
            <div className="mt-9 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {categories.map(([title, text, emoji, to]) => (
                <Link key={title} to={to} className="group rounded-2xl border border-surface-border bg-surface-card p-5 transition hover:-translate-y-0.5 hover:border-brand/50 hover:shadow-card">
                  <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-soft text-3xl" aria-hidden="true">{emoji}</span>
                  <h3 className="mt-5 text-sm font-extrabold text-ink group-hover:text-brand-dark">{title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-ink-muted">{text}</p>
                  <span className="mt-4 inline-flex items-center text-xs font-extrabold text-brand">Browse category <ArrowRight className="ml-1 h-3.5 w-3.5" aria-hidden="true" /></span>
                </Link>
              ))}
            </div>
          </div>
        </section>

        <section className="px-4 pb-16 sm:px-6 lg:px-8 lg:pb-20">
          <div className="relative mx-auto max-w-7xl overflow-hidden rounded-[2rem] bg-brand px-6 py-12 text-brand-on sm:px-10 lg:px-16">
            <div className="absolute -right-10 -top-20 h-64 w-64 rounded-full bg-white/15 blur-3xl" aria-hidden="true" />
            <div className="relative flex flex-col items-start justify-between gap-7 md:flex-row md:items-center">
              <div className="max-w-2xl">
                <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-brand-on/75">Ready to explore?</p>
                <h2 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">See the FASTY experience in action.</h2>
                <p className="mt-3 text-sm leading-relaxed text-brand-on/80">Browse the fictional catalogue, place a simulated order and follow it through the connected demo workspaces.</p>
              </div>
              <Link to="/demo" className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-extrabold text-brand-dark shadow-card transition hover:-translate-y-0.5">
                Explore the demo <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-surface-border bg-surface-card">
        <div className="mx-auto flex max-w-7xl flex-col gap-5 px-4 py-8 sm:px-6 md:flex-row md:items-center md:justify-between lg:px-8">
          <div>
            <p className="text-lg font-extrabold tracking-tight text-brand">FASTY</p>
            <p className="mt-1 text-xs text-ink-muted">A fictional grocery delivery demonstration.</p>
          </div>
          <nav className="flex flex-wrap gap-x-5 gap-y-2 text-xs font-semibold text-ink-muted" aria-label="Footer navigation">
            <a href="#how-it-works" className="hover:text-brand-dark">How it works</a>
            <a href="#features" className="hover:text-brand-dark">Features</a>
            <Link to="/demo" className="hover:text-brand-dark">Explore demo</Link>
            <Link to="/shop" className="hover:text-brand-dark">Shop catalogue</Link>
          </nav>
          <span className="rounded-full border border-brand/20 bg-brand-soft px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-wider text-brand-dark">Demonstration only</span>
        </div>
      </footer>
    </div>
  );
}

function SectionIntro({ eyebrow, title, text }) {
  return (
    <div className="max-w-2xl">
      <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-brand">{eyebrow}</p>
      <h2 className="mt-3 text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">{title}</h2>
      <p className="mt-3 text-sm leading-relaxed text-ink-muted sm:text-base">{text}</p>
    </div>
  );
}
