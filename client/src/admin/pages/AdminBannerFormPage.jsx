import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Save, Upload } from 'lucide-react';
import { getAdminBanner, createBanner, updateBanner } from '../../api/endpoints.js';
import { useApi } from '../../hooks/useApi.js';
import { useTheme } from '../../theme/ThemeProvider.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Card } from '../../components/ui/Card.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { validateBannerForm } from '../../utils/bannerValidation.js';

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

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

/** Compresses a selected image into a small data URL stored with the banner document. */
function readImageAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error('The selected file is not a valid image.'));
      image.onload = () => {
        const scale = Math.min(1, 1200 / Math.max(image.width || 1, image.height || 1));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        const context = canvas.getContext('2d');
        if (!context) {
          reject(new Error('Image processing is not available in this browser.'));
          return;
        }
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
        if (dataUrl.length > 390_000) {
          reject(new Error('Processed image is too large. Try a smaller image or an image URL.'));
          return;
        }
        resolve(dataUrl);
      };
      image.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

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
  const [imageStatus, setImageStatus] = useState('idle');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');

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

  useEffect(() => {
    setImageStatus(form.image ? 'loading' : 'idle');
  }, [form.image]);

  const updateField = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
    if (field === 'image') setUploadError('');
  };

  const handleFileChange = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setUploadError('');
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setUploadError('Choose a PNG, JPEG or WebP image.');
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setUploadError('Image must be 5 MB or smaller (or paste an image URL).');
      return;
    }
    setUploading(true);
    try {
      const dataUrl = await readImageAsDataUrl(file);
      updateField('image', dataUrl);
    } catch (err) {
      setUploadError(err.message);
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setActionError('');
    const nextErrors = validateBannerForm(form, imageStatus);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setIsSubmitting(true);
    try {
      const payload = {
        title: form.title.trim(),
        description: form.description,
        image: form.image.trim(),
        ctaText: form.ctaText,
        destination: form.destination.trim(),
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
      const details = Array.isArray(err.details)
        ? ` (${err.details.map((item) => item.message || JSON.stringify(item)).join('; ')})`
        : err.details ? ` (${err.details})` : '';
      setActionError(`${err.message}${details}`);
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
            <div className="sm:col-span-2">
              <label htmlFor="banner-image" className="mb-1.5 block text-xs font-bold text-ink">
                Image URL
              </label>
              <input
                id="banner-image"
                type="text"
                value={form.image.startsWith('data:') ? '' : form.image}
                onChange={(event) => updateField('image', event.target.value)}
                placeholder={form.image.startsWith('data:') ? 'Uploaded image stored with this banner' : 'https://example.com/banner.jpg'}
                className="h-11 w-full rounded-xl border border-surface-border bg-surface-alt px-3 text-sm font-semibold text-ink focus:border-brand focus:bg-surface-card"
              />
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-surface-border bg-surface-card px-3 py-2 text-xs font-bold text-ink hover:border-brand">
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  {uploading ? 'Processing image…' : 'Upload image'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleFileChange}
                    disabled={uploading}
                    className="sr-only"
                    aria-label="Upload banner image"
                  />
                </label>
                <span className="text-[11px] text-ink-muted">
                  PNG, JPEG or WebP (max 5 MB) — stored with the banner record, no external upload service.
                </span>
              </div>
              {uploadError && <p className="mt-1.5 text-xs font-semibold text-rose-700" role="alert">{uploadError}</p>}
              {errors.image && <p className="mt-1 text-xs text-rose-700">{errors.image}</p>}
              {form.image && (
                <div className="mt-3 overflow-hidden rounded-xl border border-surface-border bg-surface-alt">
                  {imageStatus === 'error' ? (
                    <p className="p-4 text-xs font-semibold text-rose-700" role="alert">
                      Image failed to load. Check the URL or upload a different image.
                    </p>
                  ) : (
                    <div className="relative">
                      {imageStatus === 'loading' && (
                        <span className="absolute right-3 top-3 rounded-md bg-surface-card/90 px-2 py-1 text-[11px] text-ink-muted">
                          Checking image…
                        </span>
                      )}
                      <img
                        src={form.image}
                        alt="Banner image preview"
                        onLoad={() => setImageStatus('loaded')}
                        onError={() => setImageStatus('error')}
                        className="max-h-48 w-full object-cover"
                      />
                    </div>
                  )}
                  {form.image.startsWith('data:') && (
                    <div className="border-t border-surface-border px-3 py-2">
                      <button
                        type="button"
                        onClick={() => updateField('image', '')}
                        className="text-xs font-bold text-rose-700 hover:underline"
                      >
                        Remove uploaded image
                      </button>
                    </div>
                  )}
                </div>
              )}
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
                placeholder="/shop or https://…"
                className="h-11 w-full rounded-xl border border-surface-border bg-surface-alt px-3 text-sm font-semibold text-ink focus:border-brand focus:bg-surface-card"
              />
              <p className="mt-1 text-[11px] text-ink-muted">Internal path (/shop) or http(s) URL. Leave blank for no link.</p>
              {errors.destination && <p className="mt-1 text-xs text-rose-700">{errors.destination}</p>}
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
          <Button type="submit" disabled={isSubmitting || uploading}>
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
