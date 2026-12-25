import { useEffect, useState } from 'react';
import { validatePromoCode } from '../../api/endpoints.js';
import { formatGhs } from '../../utils/cartMath.js';
import { Button } from '../ui/Button.jsx';

export function PromoCodeForm({ lines, fulfilmentMethod = 'delivery', appliedPromo, setAppliedPromo, notify }) {
  const [promoInput, setPromoInput] = useState(appliedPromo?.code || '');
  const [promoError, setPromoError] = useState('');
  const [promoLoading, setPromoLoading] = useState(false);

  useEffect(() => {
    if (lines.length === 0 && appliedPromo) setAppliedPromo(null);
  }, [lines.length, appliedPromo, setAppliedPromo]);

  const applyPromo = async (event) => {
    event.preventDefault();
    const code = promoInput.trim().toUpperCase();
    if (!code) {
      setPromoError('Enter a promo code.');
      return;
    }
    setPromoError('');
    setPromoLoading(true);
    try {
      const result = await validatePromoCode({
        code,
        items: lines.map(({ product, quantity }) => ({ productId: product.id, quantity })),
        fulfilmentMethod
      });
      setAppliedPromo(result.data);
      setPromoInput(result.data.code);
      if (notify) notify(`Promo ${result.data.code} applied`, 'success');
    } catch (err) {
      setAppliedPromo(null);
      setPromoError(err.message);
    } finally {
      setPromoLoading(false);
    }
  };

  const removePromo = () => {
    setAppliedPromo(null);
    setPromoInput('');
    setPromoError('');
  };

  return (
    <div className="mt-4 rounded-xl border border-surface-border bg-surface-alt p-3.5">
      <label htmlFor="promoCode" className="block text-xs font-bold text-ink">
        Promo code <span className="font-medium text-ink-muted">(optional)</span>
      </label>
      {appliedPromo ? (
        <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs">
          <div>
            <p className="font-extrabold text-emerald-800">{appliedPromo.code}</p>
            <p className="mt-0.5 text-emerald-700">
              -{formatGhs(appliedPromo.discountAmountGhs)} off your basket
            </p>
          </div>
          <Button type="button" variant="ghost" size="sm" onClick={removePromo}>
            Remove
          </Button>
        </div>
      ) : (
        <form onSubmit={applyPromo} className="mt-2 flex gap-2">
          <input
            id="promoCode"
            type="text"
            value={promoInput}
            onChange={(event) => {
              setPromoInput(event.target.value);
              setPromoError('');
            }}
            placeholder="Enter promo code"
            autoComplete="off"
            className="h-10 min-w-0 flex-1 rounded-lg border border-surface-border bg-surface-card px-3 text-sm font-semibold uppercase text-ink placeholder:normal-case placeholder:text-ink-muted focus:border-brand"
          />
          <Button type="submit" size="sm" disabled={promoLoading || lines.length === 0}>
            {promoLoading ? 'Checking…' : 'Apply'}
          </Button>
        </form>
      )}
      {promoError && <p className="mt-2 text-xs font-semibold text-rose-700" role="alert">{promoError}</p>}
    </div>
  );
}
