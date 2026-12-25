import { useEffect, useState } from 'react';
import { Save, Sparkles, Upload } from 'lucide-react';
import { getAdminHero, updateAdminHero } from '../../api/endpoints.js';
import { useApi } from '../../hooks/useApi.js';
import { useTheme } from '../../theme/ThemeProvider.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Card } from '../../components/ui/Card.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { isValidHeroDestination, resolveHeroLink } from '../../utils/bannerValidation.js';

export const DEFAULT_HERO = {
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

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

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
        if (!context) return reject(new Error('Image processing is not available in this browser.'));
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
        if (dataUrl.length > 390_000) return reject(new Error('Processed image is too large. Try a smaller image or an image URL.'));
        resolve(dataUrl);
      };
      image.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function HeroPreview({ hero }) {
  const primary = resolveHeroLink(hero.primaryButtonDestination);
  const secondary = resolveHeroLink(hero.secondaryButtonDestination);
  return (
    <div className="hero-glow relative overflow-hidden rounded-[2rem] border border-surface-border p-6 sm:p-8">
      <div className="relative grid items-center gap-6 lg:grid-cols-[1.05fr_0.95fr]">
        <div>
          <Badge tone="brand"><Sparkles className="h-3.5 w-3.5" aria-hidden="true" />{hero.badgeText || 'Badge text'}</Badge>
          <h3 className="mt-4 text-3xl font-extrabold leading-tight text-ink">
            {hero.headline || 'Main headline'} <span className="text-brand">{hero.highlightedHeadline}</span>
          </h3>
          <p className="mt-3 max-w-xl text-sm leading-relaxed text-ink-muted">{hero.description || 'Hero description'}</p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button size="sm" disabled={!primary}>{hero.primaryButtonText || 'Primary button'}</Button>
            <Button size="sm" variant="outline" disabled={!secondary}>{hero.secondaryButtonText || 'Secondary button'}</Button>
          </div>
        </div>
        {hero.image ? (
          <img src={hero.image} alt="Homepage hero preview" className="max-h-56 w-full rounded-2xl object-cover shadow-card" />
        ) : (
          <div className="flex min-h-40 items-center justify-center rounded-2xl bg-brand-soft text-sm font-bold text-brand-dark">FASTY hero illustration</div>
        )}
      </div>
    </div>
  );
}

export function AdminHeroPage() {
  const { demoToken } = useTheme();
  const result = useApi(() => getAdminHero(demoToken), [demoToken]);
  const [form, setForm] = useState(DEFAULT_HERO);
  const [errors, setErrors] = useState({});
  const [actionError, setActionError] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [imageStatus, setImageStatus] = useState('idle');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (result.data) setForm({ ...DEFAULT_HERO, ...result.data });
  }, [result.data]);

  const updateField = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
    setSaved(false);
    if (field === 'image') {
      setUploadError('');
      setImageStatus(value ? 'loading' : 'idle');
    }
  };

  const handleFileChange = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setUploadError('Choose a PNG, JPEG or WebP image.');
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setUploadError('Image must be 5 MB or smaller (or paste an image URL).');
      return;
    }
    setUploading(true);
    setUploadError('');
    try {
      updateField('image', await readImageAsDataUrl(file));
    } catch (error) {
      setUploadError(error.message);
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setActionError('');
    const nextErrors = {};
    if (!form.headline.trim()) nextErrors.headline = 'Enter a main headline.';
    if (!form.primaryButtonText.trim()) nextErrors.primaryButtonText = 'Enter primary button text.';
    if (!isValidHeroDestination(form.primaryButtonDestination)) nextErrors.primaryButtonDestination = 'Use /path, #anchor, or an http(s) URL.';
    if (!isValidHeroDestination(form.secondaryButtonDestination)) nextErrors.secondaryButtonDestination = 'Use /path, #anchor, or an http(s) URL.';
    if (imageStatus === 'error') nextErrors.image = 'This image could not be loaded.';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;
    setIsSubmitting(true);
    try {
      await updateAdminHero({ ...form, image: form.image.trim() }, demoToken);
      setSaved(true);
      await result.reload();
    } catch (error) {
      setActionError(error.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (result.isLoading) return <div className="flex items-center gap-2 text-sm text-ink-muted"><Spinner label="Loading homepage hero" /> Loading homepage hero…</div>;
  if (result.error) return <Alert tone="error" title="Could not load homepage hero">{result.error}</Alert>;

  const field = (name, label, options = {}) => (
    <div className={options.wide ? 'sm:col-span-2' : ''}>
      <label htmlFor={`hero-${name}`} className="mb-1.5 block text-xs font-bold text-ink">{label}</label>
      {options.textarea ? (
        <textarea id={`hero-${name}`} rows={3} value={form[name]} onChange={(event) => updateField(name, event.target.value)} className="w-full rounded-xl border border-surface-border bg-surface-alt px-3 py-2 text-sm font-semibold text-ink focus:border-brand focus:bg-surface-card" />
      ) : (
        <input id={`hero-${name}`} type="text" value={form[name]} onChange={(event) => updateField(name, event.target.value)} placeholder={options.placeholder} className="h-11 w-full rounded-xl border border-surface-border bg-surface-alt px-3 text-sm font-semibold text-ink focus:border-brand focus:bg-surface-card" />
      )}
      {errors[name] && <p className="mt-1 text-xs text-rose-700">{errors[name]}</p>}
    </div>
  );

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
      <div><h1 className="text-3xl font-extrabold tracking-tight text-ink">Homepage Hero</h1><p className="mt-1.5 text-sm text-ink-muted">Edit the single promotional hero shown on the customer demo homepage.</p></div>
      <form onSubmit={handleSubmit} className="space-y-6">
        <Card className="p-6">
          <h2 className="text-lg font-extrabold text-ink">Hero content</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {field('badgeText', 'Small badge text', { wide: true })}
            {field('headline', 'Main headline')}
            {field('highlightedHeadline', 'Highlighted headline')}
            {field('description', 'Description', { wide: true, textarea: true })}
            {field('primaryButtonText', 'Primary button text')}
            {field('primaryButtonDestination', 'Primary button destination', { placeholder: '/shop or https://…' })}
            {field('secondaryButtonText', 'Secondary button text')}
            {field('secondaryButtonDestination', 'Secondary button destination', { placeholder: '#demo-flow or /shop' })}
            <div className="sm:col-span-2">
              <label className="flex items-center gap-2 text-sm font-semibold text-ink"><input type="checkbox" checked={form.isActive} onChange={(event) => updateField('isActive', event.target.checked)} /> Hero is active</label>
              <p className="mt-1 text-xs text-ink-muted">When inactive, the promotional hero is hidden without affecting the rest of the homepage.</p>
            </div>
          </div>
        </Card>
        <Card className="p-6">
          <h2 className="text-lg font-extrabold text-ink">Hero image</h2>
          <div className="mt-4">
            <label htmlFor="hero-image" className="mb-1.5 block text-xs font-bold text-ink">Image URL</label>
            <input id="hero-image" type="text" value={form.image.startsWith('data:') ? '' : form.image} onChange={(event) => updateField('image', event.target.value)} placeholder={form.image.startsWith('data:') ? 'Uploaded image stored with the hero' : 'https://example.com/hero.jpg'} className="h-11 w-full rounded-xl border border-surface-border bg-surface-alt px-3 text-sm font-semibold text-ink focus:border-brand focus:bg-surface-card" />
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-surface-border bg-surface-card px-3 py-2 text-xs font-bold text-ink hover:border-brand"><Upload className="h-3.5 w-3.5" aria-hidden="true" />{uploading ? 'Processing image…' : 'Upload image'}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleFileChange} disabled={uploading} className="sr-only" aria-label="Upload hero image" /></label>
              <span className="text-[11px] text-ink-muted">PNG, JPEG or WebP (max 5 MB), compressed before persistence.</span>
              {form.image && <button type="button" onClick={() => updateField('image', '')} className="text-xs font-bold text-rose-700 hover:underline">Remove image</button>}
            </div>
            {uploadError && <p className="mt-1.5 text-xs font-semibold text-rose-700" role="alert">{uploadError}</p>}
            {errors.image && <p className="mt-1 text-xs text-rose-700">{errors.image}</p>}
            {form.image && <div className="mt-3 overflow-hidden rounded-xl border border-surface-border bg-surface-alt"><img src={form.image} alt="Hero image preview" onLoad={() => setImageStatus('loaded')} onError={() => setImageStatus('error')} className="max-h-56 w-full object-cover" /></div>}
          </div>
        </Card>
        <Card className="p-6"><h2 className="text-lg font-extrabold text-ink">Preview before publishing</h2><p className="mt-1 text-xs text-ink-muted">This preview is local to this form until you save.</p><div className="mt-4"><HeroPreview hero={form} /></div></Card>
        {actionError && <Alert tone="error" title="Could not save homepage hero">{actionError}</Alert>}
        {saved && <Alert tone="success" title="Homepage hero saved">The customer-facing hero has been updated.</Alert>}
        <Button type="submit" disabled={isSubmitting || uploading}><Save className="h-4 w-4" aria-hidden="true" />{isSubmitting ? 'Saving…' : 'Save homepage hero'}</Button>
      </form>
    </div>
  );
}
