import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Save } from 'lucide-react';
import { getAdminBanner, createBanner, updateBanner } from '../../api/endpoints.js';
import { useApi } from '../../hooks/useApi.js';
import { useTheme } from '../../theme/ThemeProvider.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Card } from '../../components/ui/Card.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';

const EMPTY_FORM = {
  title: '',
  description: '',
  image: '',
  ctaText: '',
  destination: '',
  startDate: '',
  endDate: '',
  isActive: true
};

export function AdminBannerFormPage() {
  const { id } = useParams();
  const { demoToken } = useTheme();
  const navigate = useNavigate();
  const isEdit = Boolean(id);

  const bannerResult = useApi(() => getAdminBanner(id, demoToken), [id, demoToken]);

  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [actionError, setActionError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isEdit && bannerResult.data) {
      setForm({
        title: bannerResult.data.title || '',
        description: bannerResult.data.description || '',
        image: bannerResult.data.image || '',
        ctaText: bannerResult.data.ctaText || '',
        destination: bannerResult.data.destination || '',
        startDate: bannerResult.data.startDate ? String(bannerResult.data.startDate).slice(0, 10) : '',
        endDate: bannerResult.data.endDate ? String(bannerResult.data.endDate).slice(0, 10) : '',
        isActive: bannerResult.data.isActive !== false
      });
    }
  }, [isEdit, bannerResult.data]);

  const updateField = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const validate = () => {
    const nextErrors = {};
    if (!form.title.trim()) nextErrors.title = 'Enter a banner title.';
    if (!form.startDate) nextErrors.startDate = 'Choose a start date.';
    if (!form.endDate) nextErrors.endDate = 'Choose an end date.';
    return nextErrors;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setActionError('');
    const nextErrors = validate();
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setIsSubmitting(true);
    try {
      const payload = {
        title: form.title.trim(),
        description: form.description,
        image: form.image,
        ctaText: form.ctaText,
        destination: form.destination,
        startDate: form.startDate,
        endDate: form.endDate,
        isActive: form.isActive
      };
      if (isEdit) {
        await updateBanner(id, payload, demoToken);
      } else {
        await createBanner(payload, demoToken);
      }
      navigate('/admin/banners');
    } catch (err) {
      setActionError(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isEdit && bannerResult.isLoading) {
    return (
      <div className="flex items-center gap-2 text-sm text-ink-muted">
        <Spinner label="Loading banner" /> Loading banner…
      </div>
    );
  }

  if (isEdit && bannerResult.error) {
    return (
      <Alert tone="error" title="Could not load the banner">
        {bannerResult.error}
      </Alert>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6">
      <Link to="/admin/banners" className="inline-flex items-center gap-1.5 text-xs font-bold text-ink-muted hover:text-brand-dark">
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        Back to banners
      </Link>
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight text-ink">
          {isEdit ? 'Edit banner' : 'New banner'}
        </h1>
        <p className="mt-1.5 text-sm text-ink-muted">
          Banners are sample promotional surfaces for the storefront.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        <Card className="p-6">
          <h2 className="text-lg font-extrabold text-ink">Banner details</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="banner-title" className="mb-1.5 block text-xs font-bold text-ink">
                Title
              </label>
              <input
                id="banner-title"
                type="text"
                value={form.title}
                onChange={(event) => updateField('title', event.target.value)}
                className="h-11 w-full rounded-xl border border-surface-border bg-surface-alt px-3 text-sm font-semibold text-ink focus:border-brand focus:bg-surface-card"
              />
              {errors.title && <p className="mt-1 text-xs text-rose-700">{errors.title}</p>}
            </div>
            <div>
              <label htmlFor="banner-start" className="mb-1.5 block text-xs font-bold text-ink">
                Start date
              </label>
              <input
                id="banner-start"
                type="date"
                value={form.startDate}
                onChange={(event) => updateField('startDate', event.target.value)}
                className="h-11 w-full rounded-xl border border-surface-border bg-surface-alt px-3 text-sm font-semibold text-ink focus:border-brand focus:bg-surface-card"
              />
              {errors.startDate && <p className="mt-1 text-xs text-rose-700">{errors.startDate}</p>}
            </div>
            <div>
              <label htmlFor="banner-end" className="mb-1.5 block text-xs font-bold text-ink">
                End date
              </label>
              <input
                id="banner-end"
                type="date"
                value={form.endDate}
                onChange={(event) => updateField('endDate', event.target.value)}
                className="h-11 w-full rounded-xl border border-surface-border bg-surface-alt px-3 text-sm font-semibold text-ink focus:border-brand focus:bg-surface-card"
              />
              {errors.endDate && <p className="mt-1 text-xs text-rose-700">{errors.endDate}</p>}
            </div>
            <div>
              <label htmlFor="banner-image" className="mb-1.5 block text-xs font-bold text-ink">
                Image
              </label>
              <input
                id="banner-image"
                type="text"
                value={form.image}
                onChange={(event) => updateField('image', event.target.value)}
                className="h-11 w-full rounded-xl border border-surface-border bg-surface-alt px-3 text-sm font-semibold text-ink focus:border-brand focus:bg-surface-card"
              />
            </div>
            <div>
              <label htmlFor="banner-cta" className="mb-1.5 block text-xs font-bold text-ink">
                CTA text
              </label>
              <input
                id="banner-cta"
                type="text"
                value={form.ctaText}
                onChange={(event) => updateField('ctaText', event.target.value)}
                className="h-11 w-full rounded-xl border border-surface-border bg-surface-alt px-3 text-sm font-semibold text-ink focus:border-brand focus:bg-surface-card"
              />
            </div>
            <div>
              <label htmlFor="banner-destination" className="mb-1.5 block text-xs font-bold text-ink">
                Destination
              </label>
              <input
                id="banner-destination"
                type="text"
                value={form.destination}
                onChange={(event) => updateField('destination', event.target.value)}
                className="h-11 w-full rounded-xl border border-surface-border bg-surface-alt px-3 text-sm font-semibold text-ink focus:border-brand focus:bg-surface-card"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="flex items-center gap-2 text-sm font-semibold text-ink">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(event) => updateField('isActive', event.target.checked)}
                />
                Banner is active
              </label>
            </div>
          </div>
          <label htmlFor="banner-description" className="mt-4 block text-xs font-bold text-ink">
            Description
          </label>
          <textarea
            id="banner-description"
            rows={3}
            value={form.description}
            onChange={(event) => updateField('description', event.target.value)}
            className="mt-1.5 w-full rounded-xl border border-surface-border bg-surface-alt px-3 py-2 text-sm font-semibold text-ink focus:border-brand focus:bg-surface-card"
          />
        </Card>

        {actionError && <Alert tone="error" title="Could not save the banner">{actionError}</Alert>}

        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={isSubmitting}>
            <Save className="h-4 w-4" aria-hidden="true" />
            {isEdit ? 'Save changes' : 'Create banner'}
          </Button>
          <Button type="button" variant="outline" onClick={() => navigate('/admin/banners')}>
            Cancel
          </Button>
        </div>
      </form>
    </div>
  );
}
