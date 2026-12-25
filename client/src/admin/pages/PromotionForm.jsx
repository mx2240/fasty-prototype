import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Save } from 'lucide-react';
import { getAdminPromotion, createPromotion, updatePromotion } from '../../api/endpoints.js';
import { useApi } from '../../hooks/useApi.js';
import { useTheme } from '../../theme/ThemeProvider.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Card } from '../../components/ui/Card.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { buildPromotionPayload, validatePromotionForm } from '../../utils/promotionValidation.js';

const EMPTY_FORM = {
  code: '',
  title: '',
  description: '',
  discountType: 'fixed',
  value: '',
  minOrderValueGhs: '',
  usageLimit: '',
  categories: '',
  productIds: '',
  startDate: '',
  endDate: '',
  isActive: true
};

export function PromotionForm() {
  const { id } = useParams();
  const { demoToken } = useTheme();
  const navigate = useNavigate();
  const isEdit = Boolean(id);

  const promotionResult = useApi(() => getAdminPromotion(id, demoToken), [id, demoToken]);

  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [actionError, setActionError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isEdit && promotionResult.data) {
      setForm({
        code: promotionResult.data.code || '',
        title: promotionResult.data.title || '',
        description: promotionResult.data.description || '',
        discountType: promotionResult.data.discountType || 'fixed',
        value: String(promotionResult.data.value ?? ''),
        minOrderValueGhs: String(promotionResult.data.minOrderValueGhs ?? ''),
        usageLimit: promotionResult.data.usageLimit ? String(promotionResult.data.usageLimit) : '',
        categories: (promotionResult.data.categories || []).join(', '),
        productIds: (promotionResult.data.productIds || []).join(', '),
        startDate: promotionResult.data.startDate ? String(promotionResult.data.startDate).slice(0, 10) : '',
        endDate: promotionResult.data.endDate ? String(promotionResult.data.endDate).slice(0, 10) : '',
        isActive: promotionResult.data.isActive !== false
      });
    }
  }, [isEdit, promotionResult.data]);

  const updateField = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setActionError('');
    const nextErrors = validatePromotionForm(form);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setIsSubmitting(true);
    try {
      const payload = buildPromotionPayload(form, isEdit);
      if (isEdit) {
        await updatePromotion(id, payload, demoToken);
      } else {
        await createPromotion(payload, demoToken);
      }
      navigate('/admin/promotions');
    } catch (err) {
      const details = Array.isArray(err.details)
        ? ` (${err.details.map((item) => item.message || JSON.stringify(item)).join('; ')})`
        : err.details ? ` (${err.details})` : '';
      setActionError(`${err.message}${details}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isEdit && promotionResult.isLoading) {
    return (
      <div className="flex items-center gap-2 text-sm text-ink-muted">
        <Spinner label="Loading promotion" /> Loading promotion…
      </div>
    );
  }

  if (isEdit && promotionResult.error) {
    return (
      <Alert tone="error" title="Could not load the promotion">
        {promotionResult.error}
      </Alert>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6">
      <Link to="/admin/promotions" className="inline-flex items-center gap-1.5 text-xs font-bold text-ink-muted hover:text-brand-dark">
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        Back to promotions
      </Link>
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight text-ink">
          {isEdit ? 'Edit promotion' : 'New promotion'}
        </h1>
        <p className="mt-1.5 text-sm text-ink-muted">
          Promotions support fixed amounts, percentages or coupon codes.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        <Card className="p-6">
          <h2 className="text-lg font-extrabold text-ink">Promotion details</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="promotion-title" className="mb-1.5 block text-xs font-bold text-ink">
                Title
              </label>
              <input
                id="promotion-title"
                type="text"
                value={form.title}
                onChange={(event) => updateField('title', event.target.value)}
                className="h-11 w-full rounded-xl border border-surface-border bg-surface-alt px-3 text-sm font-semibold text-ink focus:border-brand focus:bg-surface-card"
              />
              {errors.title && <p className="mt-1 text-xs text-rose-700">{errors.title}</p>}
            </div>
            <div>
              <label htmlFor="promotion-code" className="mb-1.5 block text-xs font-bold text-ink">
                Code
              </label>
              <input
                id="promotion-code"
                type="text"
                value={form.code}
                onChange={(event) => updateField('code', event.target.value)}
                placeholder="Required for coupons"
                className="h-11 w-full rounded-xl border border-surface-border bg-surface-alt px-3 text-sm font-semibold text-ink focus:border-brand focus:bg-surface-card"
              />
              {errors.code && <p className="mt-1 text-xs text-rose-700">{errors.code}</p>}
            </div>
            <div>
              <label htmlFor="promotion-type" className="mb-1.5 block text-xs font-bold text-ink">
                Type
              </label>
              <select
                id="promotion-type"
                value={form.discountType}
                onChange={(event) => updateField('discountType', event.target.value)}
                className="h-11 w-full rounded-xl border border-surface-border bg-surface-alt px-3 text-sm font-semibold text-ink focus:border-brand"
              >
                <option value="fixed">Fixed amount</option>
                <option value="percentage">Percentage</option>
                <option value="coupon">Coupon</option>
              </select>
            </div>
            <div>
              <label htmlFor="promotion-value" className="mb-1.5 block text-xs font-bold text-ink">
                Value {form.discountType === 'percentage' ? '(percent, max 100)' : '(GHS)'}
              </label>
              <input
                id="promotion-value"
                type="number"
                min="0"
                step="0.01"
                value={form.value}
                onChange={(event) => updateField('value', event.target.value)}
                className="h-11 w-full rounded-xl border border-surface-border bg-surface-alt px-3 text-sm font-semibold text-ink focus:border-brand focus:bg-surface-card"
              />
              {errors.value && <p className="mt-1 text-xs text-rose-700">{errors.value}</p>}
            </div>
            <div>
              <label htmlFor="promotion-min-order" className="mb-1.5 block text-xs font-bold text-ink">
                Minimum order value (GHS)
              </label>
              <input
                id="promotion-min-order"
                type="number"
                min="0"
                step="0.01"
                value={form.minOrderValueGhs}
                onChange={(event) => updateField('minOrderValueGhs', event.target.value)}
                className="h-11 w-full rounded-xl border border-surface-border bg-surface-alt px-3 text-sm font-semibold text-ink focus:border-brand focus:bg-surface-card"
              />
              {errors.minOrderValueGhs && <p className="mt-1 text-xs text-rose-700">{errors.minOrderValueGhs}</p>}
            </div>
            <div>
              <label htmlFor="promotion-usage-limit" className="mb-1.5 block text-xs font-bold text-ink">
                Usage limit <span className="font-medium text-ink-muted">(optional)</span>
              </label>
              <input
                id="promotion-usage-limit"
                type="number"
                min="1"
                step="1"
                value={form.usageLimit}
                onChange={(event) => updateField('usageLimit', event.target.value)}
                placeholder="Unlimited"
                className="h-11 w-full rounded-xl border border-surface-border bg-surface-alt px-3 text-sm font-semibold text-ink focus:border-brand focus:bg-surface-card"
              />
              {errors.usageLimit && <p className="mt-1 text-xs text-rose-700">{errors.usageLimit}</p>}
            </div>
            <div>
              <label htmlFor="promotion-categories" className="mb-1.5 block text-xs font-bold text-ink">
                Eligible categories (comma separated)
              </label>
              <input
                id="promotion-categories"
                type="text"
                value={form.categories}
                onChange={(event) => updateField('categories', event.target.value)}
                className="h-11 w-full rounded-xl border border-surface-border bg-surface-alt px-3 text-sm font-semibold text-ink focus:border-brand focus:bg-surface-card"
              />
            </div>
            <div>
              <label htmlFor="promotion-product-ids" className="mb-1.5 block text-xs font-bold text-ink">
                Eligible product IDs (comma separated)
              </label>
              <input
                id="promotion-product-ids"
                type="text"
                value={form.productIds}
                onChange={(event) => updateField('productIds', event.target.value)}
                className="h-11 w-full rounded-xl border border-surface-border bg-surface-alt px-3 text-sm font-semibold text-ink focus:border-brand focus:bg-surface-card"
              />
            </div>
            <div>
              <label htmlFor="promotion-start" className="mb-1.5 block text-xs font-bold text-ink">
                Start date
              </label>
              <input
                id="promotion-start"
                type="date"
                value={form.startDate}
                onChange={(event) => updateField('startDate', event.target.value)}
                className="h-11 w-full rounded-xl border border-surface-border bg-surface-alt px-3 text-sm font-semibold text-ink focus:border-brand focus:bg-surface-card"
              />
              {errors.startDate && <p className="mt-1 text-xs text-rose-700">{errors.startDate}</p>}
            </div>
            <div>
              <label htmlFor="promotion-end" className="mb-1.5 block text-xs font-bold text-ink">
                End date
              </label>
              <input
                id="promotion-end"
                type="date"
                value={form.endDate}
                onChange={(event) => updateField('endDate', event.target.value)}
                className="h-11 w-full rounded-xl border border-surface-border bg-surface-alt px-3 text-sm font-semibold text-ink focus:border-brand focus:bg-surface-card"
              />
              {errors.endDate && <p className="mt-1 text-xs text-rose-700">{errors.endDate}</p>}
            </div>
            <div className="sm:col-span-2">
              <label className="flex items-center gap-2 text-sm font-semibold text-ink">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(event) => updateField('isActive', event.target.checked)}
                />
                Promotion is active
              </label>
            </div>
          </div>
          <label htmlFor="promotion-description" className="mt-4 block text-xs font-bold text-ink">
            Description
          </label>
          <textarea
            id="promotion-description"
            rows={3}
            value={form.description}
            onChange={(event) => updateField('description', event.target.value)}
            className="mt-1.5 w-full rounded-xl border border-surface-border bg-surface-alt px-3 py-2 text-sm font-semibold text-ink focus:border-brand focus:bg-surface-card"
          />
        </Card>

        {actionError && <Alert tone="error" title="Could not save the promotion">{actionError}</Alert>}

        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={isSubmitting}>
            <Save className="h-4 w-4" aria-hidden="true" />
            {isEdit ? 'Save changes' : 'Create promotion'}
          </Button>
          <Button type="button" variant="outline" onClick={() => navigate('/admin/promotions')}>
            Cancel
          </Button>
        </div>
      </form>
    </div>
  );
}
