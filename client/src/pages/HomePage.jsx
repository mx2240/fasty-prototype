import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Bike,
  Clock3,
  CreditCard,
  LayoutDashboard,
  PackageCheck,
  ShieldAlert,
  ShoppingBag,
  Sparkles,
  Warehouse
} from 'lucide-react';
import { getHealth, getProducts as fetchProducts, getStorefrontPromotions, getStorefrontBanners, getStorefrontHero } from '../api/endpoints.js';
import { HeroBasket } from '../components/catalog/HeroBasket.jsx';
import { ProductCard } from '../components/catalog/ProductCard.jsx';
import { ThemeSwitcher } from '../components/theme/ThemeSwitcher.jsx';
import { Alert } from '../components/ui/Alert.jsx';
import { Badge } from '../components/ui/Badge.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card } from '../components/ui/Card.jsx';
import { SectionHeading } from '../components/ui/SectionHeading.jsx';
import { Spinner } from '../components/ui/Spinner.jsx';
import { CATEGORY_VISUALS, CURATED_SECTIONS, STOREFRONT_IMAGE_ASSETS } from '../config/storefront.js';
import { useApi } from '../hooks/useApi.js';
import { formatGhs } from '../utils/cartMath.js';
import { resolveBannerLink, resolveHeroLink } from '../utils/bannerValidation.js';

const MODULES = [
  { title: 'Admin Dashboard', icon: LayoutDashboard, summary: 'Catalogue, theme, orders and business overview.', to: '/admin' },
  { title: 'Warehouse Dashboard', icon: Warehouse, summary: 'Pick, pack and hand off demo orders.', to: '/warehouse' },
  { title: 'Rider Dashboard', icon: Bike, summary: 'Assignments and delivery status updates.', to: '/rider' }
];

const DEFAULT_HERO = {
  badgeText: 'Kumasi launch · Interactive prototype',
  headline: 'Fresh groceries,',
  highlightedHeadline: 'moving at FASTY speed.',
  description: 'Explore a fictional Kumasi grocery catalogue, build your basket and place a simulated order. A clean, modern shopping experience built for the next stage of FASTY.',
  primaryButtonText: 'Shop groceries',
  primaryButtonDestination: '/shop',
  secondaryButtonText: 'How the demo works',
  secondaryButtonDestination: '#demo-flow',
  image: '',
  isActive: true
};

function HeroAction({ destination, children, variant = 'primary' }) {
  const link = resolveHeroLink(destination);
  if (!link) return <Button variant={variant} size="lg" disabled>{children}</Button>;
  if (link.kind === 'external') {
    return <a href={link.href} target="_blank" rel="noreferrer"><Button variant={variant} size="lg">{children}</Button></a>;
  }
  return <Link to={link.href}><Button variant={variant} size="lg">{children}</Button></Link>;
}

function byIds(products, ids) {
  const map = new Map();
  for (const product of products) {
    map.set(product.id, product);
    if (product.slug) map.set(product.slug, product);
  }
  return ids.map((id) => map.get(id)).filter(Boolean);
}

export function selectRecommendedProducts(products) {
  const curated = byIds(products, CURATED_SECTIONS.recommended);
  if (curated.length > 0) return curated;

  return products
    .filter((product) => product.isActive !== false && Number(product.stock) > 0)
    .slice(0, 4);
}

export function HomePage() {
  const health = useApi(getHealth);
  const catalogue = useApi(fetchProducts);
  const promotions = useApi(getStorefrontPromotions);
  const banners = useApi(getStorefrontBanners);
  const hero = useApi(getStorefrontHero);
  const storefrontOffersReady = !promotions.isLoading && !promotions.error && !banners.isLoading && !banners.error;

  const products = useMemo(() => catalogue.data || [], [catalogue.data]);
  const categories = useMemo(() => {
    const counts = new Map();
    for (const product of products) {
      counts.set(product.category, (counts.get(product.category) || 0) + 1);
    }
    return Array.from(counts, ([name, count]) => ({
      name,
      count,
      ...(CATEGORY_VISUALS[name] || { emoji: '🛒', tint: '#FCE7F3' })
    })).sort((a, b) => a.name.localeCompare(b.name));
  }, [products]);

  const popular = useMemo(() => byIds(products, CURATED_SECTIONS.popular), [products]);
  const offers = useMemo(() => byIds(products, CURATED_SECTIONS.offers), [products]);
  const recommended = useMemo(() => selectRecommendedProducts(products), [products]);
  const heroContent = { ...DEFAULT_HERO, ...(hero.data || {}) };
  const fresh = useMemo(
    () => products.filter((product) => product.category === 'Fresh Produce'),
    [products]
  );

  return (
    <div className="mx-auto max-w-7xl space-y-14 px-4 py-6 sm:px-6 lg:px-8">
      {/* Editable promotional hero. It falls back to the prototype copy if the API is unavailable. */}
      {heroContent.isActive !== false && <section className="hero-glow relative overflow-hidden rounded-[2rem] border border-surface-border px-6 py-9 sm:px-10 sm:py-12 lg:px-14 lg:py-14">
        <div className="relative grid items-center gap-10 lg:grid-cols-[1.05fr_0.95fr]">
          <div className="animate-rise">
            <Badge tone="brand">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              {heroContent.badgeText}
            </Badge>
            <h1 className="mt-5 text-4xl font-extrabold leading-[1.08] tracking-tight text-ink sm:text-5xl lg:text-[3.5rem]">
              {heroContent.headline}{' '}
              <span className="text-brand">{heroContent.highlightedHeadline}</span>
            </h1>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-ink-muted">
              {heroContent.description}
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <HeroAction destination={heroContent.primaryButtonDestination}>
                {heroContent.primaryButtonText} <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </HeroAction>
              <HeroAction destination={heroContent.secondaryButtonDestination} variant="outline">
                {heroContent.secondaryButtonText}
              </HeroAction>
            </div>
            <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-xs font-semibold text-ink-muted">
              <span><strong className="text-ink">{products.length || 12}</strong> sample groceries</span>
              <span><strong className="text-ink">{categories.length || 6}</strong> categories</span>
              <span><strong className="text-ink">4</strong> theme presets</span>
              <span><strong className="text-ink">100%</strong> simulated data</span>
            </div>
          </div>

          {heroContent.image ? (
            <img src={heroContent.image} alt="" className="max-h-80 w-full rounded-3xl object-cover shadow-card" />
          ) : (
            <HeroBasket products={products} />
          )}
        </div>
      </section>}

      {/* Prototype trust strip */}
      <section aria-label="Prototype information">
        {health.isLoading ? (
          <div className="flex items-center gap-2 rounded-xl border border-surface-border bg-surface-card px-4 py-3 text-sm text-ink-muted">
            <Spinner label="Checking API status" /> Checking API connection…
          </div>
        ) : health.error ? (
          <Alert tone="error" title="Backend not reachable">
            {health.error} — run <code>npm run dev</code> from the project root.
          </Alert>
        ) : (
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-surface-border bg-surface-card px-4 py-3 text-xs text-ink-muted">
            <span className="flex items-center gap-2 font-semibold text-emerald-700">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              API online
            </span>
            <span>Database mode: <strong className="text-ink">{health.data.databaseMode}</strong></span>
            <span>Demo delivery fee: <strong className="text-ink">GHS 12.00</strong></span>
            <span>Payments: <strong className="text-ink">simulated</strong></span>
            <span className="flex items-center gap-1.5">
              <ShieldAlert className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
              Sample Kumasi areas only · no live delivery coverage configured
            </span>
          </div>
        )}
      </section>

      {/* Categories */}
      <section aria-labelledby="categories-heading">
        <SectionHeading
          eyebrow="Shop by aisle"
          title="Browse the aisles"
          description="Sample categories from the fictional Kumasi catalogue."
          actionTo="/shop"
          actionLabel="View all products"
        />
        <h2 id="categories-heading" className="sr-only">Product categories</h2>
        {catalogue.isLoading ? (
          <div className="mt-6 flex items-center gap-2 text-sm text-ink-muted">
            <Spinner label="Loading categories" /> Loading categories…
          </div>
        ) : (
          <div className="no-scrollbar mt-6 flex gap-3 overflow-x-auto pb-2 sm:grid sm:grid-cols-3 lg:grid-cols-6">
            {categories.map((category) => (
              <Link
                key={category.name}
                to={`/shop?category=${encodeURIComponent(category.name)}`}
                className="group flex min-w-[150px] flex-col items-start rounded-2xl border border-surface-border bg-surface-card p-4 transition-all hover:-translate-y-0.5 hover:border-brand/60 hover:shadow-card"
              >
                <span
                  className="flex h-12 w-12 items-center justify-center rounded-xl text-2xl shadow-soft"
                  style={{ background: `radial-gradient(circle at 30% 25%, ${category.tint}, #ffffff)` }}
                  aria-hidden="true"
                >
                  {category.emoji}
                </span>
                <p className="mt-3 text-sm font-bold text-ink group-hover:text-brand-dark">
                  {category.name}
                </p>
                <p className="text-[11px] font-semibold text-ink-muted">
                  {category.count} sample items
                </p>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Catalogue error */}
      {catalogue.error && (
        <Alert tone="error" title="Could not load the sample catalogue">
          {catalogue.error}
        </Alert>
      )}

      {/* Popular products */}
      <section>
        <SectionHeading
          eyebrow="Customer favourites"
          title="Popular picks"
          description="Everyday sample essentials, priced in Ghana cedis."
          actionTo="/shop"
          actionLabel="Explore the full catalogue"
        />
        {renderProductGrid(catalogue.isLoading, popular)}
      </section>

      {/* Promotional banners */}
      <section aria-label="Sample promotions" className="grid gap-4 lg:grid-cols-2">
        {storefrontOffersReady ? (
          renderStorefrontOffers(promotions.data, banners.data)
        ) : (
        <>
        <div id="offers" className="brand-gradient relative overflow-hidden rounded-3xl p-7 text-brand-on shadow-card sm:p-9">
          <img
            src={STOREFRONT_IMAGE_ASSETS.market}
            alt=""
            loading="lazy"
            decoding="async"
            className="absolute inset-0 h-full w-full object-cover opacity-20 mix-blend-luminosity"
          />
          <div className="pointer-events-none absolute inset-0 bg-brand/70" aria-hidden="true" />
          <div className="pointer-events-none absolute -right-10 -top-10 h-44 w-44 rounded-full bg-white/15 blur-2xl" aria-hidden="true" />
          <div className="relative z-10 max-w-sm">
            <Badge className="border-white/25 bg-white/15 text-brand-on">Sample promotion</Badge>
            <h2 className="mt-4 text-2xl font-extrabold leading-tight sm:text-3xl">
              Build a weekday basket in minutes
            </h2>
            <p className="mt-2 text-sm text-brand-on/85">
              Illustrative sample picks from the catalogue — no live discounts or real offers.
            </p>
            <Link to="/shop?category=Pantry" className="mt-5 inline-block">
              <Button variant="outline" size="sm" className="border-white/40 bg-white/95 text-brand-dark hover:bg-white">
                Browse pantry picks
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </Link>
          </div>
        </div>

        <div className="relative overflow-hidden rounded-3xl border border-surface-border bg-brand-soft p-7 sm:p-9">
          <img
            src={STOREFRONT_IMAGE_ASSETS.produce}
            alt=""
            loading="lazy"
            decoding="async"
            className="absolute inset-0 h-full w-full object-cover opacity-15"
          />
          <div className="pointer-events-none absolute inset-0 bg-brand-soft/85" aria-hidden="true" />
          <div className="pointer-events-none absolute -bottom-12 -right-8 h-40 w-40 rounded-full bg-brand/10 blur-2xl" aria-hidden="true" />
          <div className="relative z-10 max-w-sm">
            <Badge tone="brand">Pickup option · demo</Badge>
            <h2 className="mt-4 text-2xl font-extrabold leading-tight text-ink sm:text-3xl">
              Prefer to collect your order?
            </h2>
            <p className="mt-2 text-sm text-ink-muted">
              Choose pickup at demo checkout with a simulated GHS 0.00 delivery fee. No real
              collection point is configured.
            </p>
            <Link to="/cart" className="mt-5 inline-block">
              <Button size="sm">
                Review your basket
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </Link>
          </div>
        </div>
        </>
        )}
      </section>

      {/* Fresh groceries */}
      <section>
        <SectionHeading
          eyebrow="From the market"
          title="Fresh groceries"
          description="Sample produce sourced from fictional Kumasi markets."
          actionTo="/shop?category=Fresh+Produce"
          actionLabel="Shop fresh produce"
        />
        {renderProductGrid(catalogue.isLoading, fresh)}
      </section>

      {/* Special offers */}
      <section>
        <SectionHeading
          eyebrow="Illustrative picks"
          title="Special offers"
          description="Sample basket highlights — prices are catalogue demo values, not live promotions."
          actionTo="/shop"
          actionLabel="See all items"
        />
        {renderProductGrid(catalogue.isLoading, offers, 'Sample pick')}
      </section>

      {/* Recommended */}
      <section>
        <SectionHeading
          eyebrow="Complete your basket"
          title="Recommended for you"
          description="More fictional favourites to round out your demo order."
          actionTo="/shop"
          actionLabel="Browse all groceries"
        />
        {renderProductGrid(catalogue.isLoading, recommended)}
      </section>

      {/* Demo journey */}
      <section id="demo-flow" className="scroll-mt-28">
        <SectionHeading
          eyebrow="Prototype journey"
          title="How the demo works"
          description="Three simple steps to test the customer ordering flow end to end."
        />
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {[
            { icon: ShoppingBag, title: '1. Build a basket', text: 'Browse the 12 sample products, filter by aisle and add items to your basket.' },
            { icon: CreditCard, title: '2. Simulated checkout', text: 'Enter fictional customer details, choose delivery or pickup and a simulated payment option.' },
            { icon: PackageCheck, title: '3. Confirm & track', text: 'Receive a unique demo order reference and view the initial order status.' }
          ].map(({ icon: Icon, title, text }) => (
            <Card key={title} className="p-5">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-soft text-brand">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <h3 className="mt-4 text-sm font-bold text-ink">{title}</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">{text}</p>
            </Card>
          ))}
        </div>
        <p className="mt-3 flex items-center gap-1.5 text-xs text-ink-muted">
          <Clock3 className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
          Demo delivery fee: {formatGhs(12)} · Pickup: {formatGhs(0)} · No real charge or GPS tracking.
        </p>
      </section>

      {/* Theme studio — preserved from foundation */}
      <section id="theme-studio" className="scroll-mt-28">
        <ThemeSwitcher />
      </section>

      {/* Roadmap */}
      <section id="roadmap" className="scroll-mt-28">
        <SectionHeading
          eyebrow="Demo workspaces"
          title="See FASTY from every angle"
          description="Switch to a fictional demo profile to explore the operating workflow behind each customer order."
        />
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {MODULES.map(({ title, icon: Icon, summary, to }) => (
            <Card key={title} className="group flex flex-col p-5 transition-all hover:-translate-y-0.5 hover:border-brand/50 hover:shadow-card">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-soft text-brand">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <h3 className="mt-4 text-sm font-bold text-ink">{title}</h3>
              <p className="mt-1.5 flex-1 text-xs leading-relaxed text-ink-muted">{summary}</p>
              <Link to={to} className="mt-4 text-[11px] font-bold uppercase tracking-wider text-brand hover:text-brand-dark">
                Open workspace →
              </Link>
            </Card>
          ))}
        </div>
      </section>
    </div>
  );
}

function isStorefrontActive(item) {
  if (!item || item.isActive === false) return false;
  const now = Date.now();
  const start = item.startDate ? new Date(item.startDate).getTime() : 0;
  const end = item.endDate ? new Date(item.endDate).getTime() : Infinity;
  return start <= now && end >= now;
}

function StorefrontBannerCard({ banner }) {
  const [imageFailed, setImageFailed] = useState(false);
  const link = resolveBannerLink(banner.destination);
  const imageSrc = banner.image && !imageFailed ? banner.image : STOREFRONT_IMAGE_ASSETS.market;
  const ctaLabel = banner.ctaText || 'Explore this sample offer';

  return (
    <Card className="relative overflow-hidden bg-brand-soft p-6">
      <img
        src={imageSrc}
        alt=""
        loading="lazy"
        decoding="async"
        onError={() => setImageFailed(true)}
        className="absolute inset-0 h-full w-full object-cover opacity-15"
      />
      <div className="relative">
        <Badge tone="brand">Sample banner</Badge>
        <h3 className="mt-3 text-lg font-extrabold text-ink">{banner.title}</h3>
        <p className="mt-1 text-sm text-ink-muted">{banner.description || 'No description.'}</p>
        {link && (link.kind === 'internal' ? (
          <Link to={link.href} className="mt-4 inline-flex text-xs font-bold text-brand-dark hover:text-brand">
            {ctaLabel} <ArrowRight className="ml-1 h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        ) : (
          <a
            href={link.href}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 inline-flex text-xs font-bold text-brand-dark hover:text-brand"
          >
            {ctaLabel} <ArrowRight className="ml-1 h-3.5 w-3.5" aria-hidden="true" />
          </a>
        ))}
      </div>
    </Card>
  );
}

function renderStorefrontOffers(promotions, banners) {
  const promotionList = (Array.isArray(promotions) ? promotions : []).filter(isStorefrontActive);
  const bannerList = (Array.isArray(banners) ? banners : []).filter(isStorefrontActive);
  if (promotionList.length === 0 && bannerList.length === 0) {
    return null;
  }
  return (
    <div className="grid gap-4">
      {promotionList.map((promotion) => (
        <Card key={promotion.id} className="p-6">
          <Badge tone="brand">{promotion.code || 'Promotion'}</Badge>
          <h3 className="mt-3 text-lg font-extrabold text-ink">{promotion.title}</h3>
          <p className="mt-1 text-sm text-ink-muted">{promotion.description || 'No description.'}</p>
          <p className="mt-2 text-xs text-ink-muted">
            {promotion.discountType === 'percentage'
              ? `${promotion.value}% off`
              : promotion.code
                ? `Use code ${promotion.code} at checkout for ${formatGhs(promotion.value)} off`
                : `GHS off ${promotion.value}`}
          </p>
        </Card>
      ))}
      {bannerList.map((banner) => (
        <StorefrontBannerCard key={banner.id} banner={banner} />
      ))}
    </div>
  );
}

function renderProductGrid(isLoading, items, highlightLabel) {
  if (isLoading) {
    return (
      <div className="mt-6 flex items-center gap-2 text-sm text-ink-muted">
        <Spinner label="Loading products" /> Loading sample groceries…
      </div>
    );
  }
  if (!items.length) {
    return (
      <Card className="mt-6 p-8 text-center text-sm text-ink-muted">
        No sample products match this section.
      </Card>
    );
  }
  return (
    <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {items.map((product) => (
        <ProductCard key={product.id} product={product} highlightLabel={highlightLabel} />
      ))}
    </div>
  );
}
