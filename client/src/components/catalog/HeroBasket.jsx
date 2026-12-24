import { CheckCircle2, Sparkles, Truck } from 'lucide-react';
import { PRODUCT_IMAGE_MAP, STOREFRONT_IMAGE_ASSETS } from '../../config/storefront.js';
import { Badge } from '../ui/Badge.jsx';

/**
 * Art-directed hero composition using local grocery photography and the
 * fictional sample catalogue.
 */
export function HeroBasket({ products = [] }) {
  const featured = products.slice(0, 4);
  const visualItems = featured.length
    ? featured
    : [
        { id: 'fallback-1', name: 'Ripe Plantain', emoji: '🍌', accent: '#FEF3C7', priceGhs: 18.5 },
        { id: 'fallback-2', name: 'Fresh Tomatoes', emoji: '🍅', accent: '#FEE2E2', priceGhs: 16 },
        { id: 'fallback-3', name: 'Farm Fresh Eggs', emoji: '🥚', accent: '#FEF3C7', priceGhs: 28.5 },
        { id: 'fallback-4', name: 'Long Grain Rice', emoji: '🍚', accent: '#EFF6FF', priceGhs: 78 }
      ];

  return (
    <div className="relative mx-auto w-full max-w-lg">
      <div className="pointer-events-none absolute -right-6 -top-6 h-40 w-40 rounded-full bg-brand/20 blur-3xl" aria-hidden="true" />
      <div className="pointer-events-none absolute -bottom-8 -left-6 h-36 w-36 rounded-full bg-brand-accent/15 blur-3xl" aria-hidden="true" />

      <div className="glass-panel relative rounded-3xl p-5 shadow-card sm:p-7">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="brand-gradient flex h-10 w-10 items-center justify-center rounded-xl text-brand-on shadow-card">
              <Sparkles className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-extrabold text-ink">Your sample basket</p>
              <p className="text-[11px] text-ink-muted">Curated from the Kumasi demo catalogue</p>
            </div>
          </div>
          <Badge tone="success">
            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
            Demo ready
          </Badge>
        </div>

        <div className="relative mt-5 h-36 overflow-hidden rounded-2xl border border-white/70 shadow-soft sm:h-44">
          <img
            src={STOREFRONT_IMAGE_ASSETS.hero}
            alt="Fresh groceries arranged in a basket"
            decoding="async"
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-ink/45 via-transparent to-transparent" aria-hidden="true" />
          <p className="absolute bottom-3 left-3 text-xs font-bold text-white drop-shadow">
            Fresh sample picks for your basket
          </p>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3">
          {visualItems.map((item, index) => (
            <div
              key={item.id}
              className={`flex items-center gap-3 rounded-2xl border border-surface-border bg-surface-card/90 p-3 shadow-soft ${
                index % 2 === 1 ? 'sm:translate-y-2' : ''
              }`}
            >
              <span className="h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-brand-soft" aria-hidden="true">
                {PRODUCT_IMAGE_MAP[item.slug] ? (
                  <img
                    src={PRODUCT_IMAGE_MAP[item.slug]}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <span
                    className="flex h-full w-full items-center justify-center text-2xl"
                    style={{ background: `radial-gradient(circle at 30% 25%, ${item.accent || '#FCE7F3'}, #ffffff)` }}
                  >
                    {item.emoji || '🛒'}
                  </span>
                )}
              </span>
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-ink">{item.name}</p>
                <p className="text-[11px] font-extrabold tabular-nums text-brand-dark">
                  GHS {Number(item.priceGhs).toFixed(2)}
                </p>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-5 flex items-center justify-between rounded-2xl border border-brand/20 bg-brand-soft/80 px-4 py-3">
          <span className="flex items-center gap-2 text-xs font-semibold text-brand-dark">
            <Truck className="h-4 w-4" aria-hidden="true" />
            Sample delivery · GHS 12.00 (demo)
          </span>
          <span className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">
            Simulated
          </span>
        </div>
      </div>

      <div className="animate-float absolute -bottom-4 -left-3 hidden rounded-2xl border border-surface-border bg-surface-card px-4 py-2.5 shadow-card sm:flex sm:items-center sm:gap-2">
        <span className="text-xl" aria-hidden="true">🥬</span>
        <div>
          <p className="text-xs font-extrabold text-ink">Fresh picks</p>
          <p className="text-[10px] text-ink-muted">Sample Kumasi items</p>
        </div>
      </div>
    </div>
  );
}
