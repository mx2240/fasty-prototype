import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Save, Upload } from 'lucide-react';
import { getAdminProduct, getCategories, createAdminProduct, updateAdminProduct } from '../../api/endpoints.js';
import { useApi } from '../../hooks/useApi.js';
import { useTheme } from '../../theme/ThemeProvider.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Card } from '../../components/ui/Card.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import {
  MAX_PRODUCT_IMAGE_BYTES,
  PRODUCT_IMAGE_TYPES,
  readProductImageAsDataUrl,
  validateProductImage
} from '../../utils/productValidation.js';

const UNIT_CHOICES = ['kg', 'g', 'piece', 'pieces', 'pack', 'package'];

const EMPTY_FORM = {
  name: '',
  category: '',
  unit: 'kg',
  priceGhs: '',
  stock: '',
  reserved: '',
  lowStockThreshold: '',
  shelfLocation: '',
  emoji: '',
  accent: '',
  origin: '',
  description: '',
  image: '',
  sku: '',
  barcode: '',
  isActive: true
};

export function AdminProductFormPage() {
  const { id } = useParams();
  const { demoToken } = useTheme();
  const navigate = useNavigate();

  const isEdit = Boolean(id);
  const categoriesResult = useApi(getCategories);
  const productResult = useApi(
    () => (isEdit ? getAdminProduct(id, demoToken) : Promise.resolve({ data: null })),
    [isEdit, id, demoToken]
  );

  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [actionError, setActionError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [imageStatus, setImageStatus] = useState('idle');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');

  useEffect(() => {
    if (isEdit && productResult.data) {
      setForm({
        name: productResult.data.name || '',
        category: productResult.data.category || '',
        unit: productResult.data.unit || 'kg',
        priceGhs: String(productResult.data.priceGhs ?? ''),
        stock: String(productResult.data.stock ?? ''),
        reserved: String(productResult.data.reserved ?? ''),
        lowStockThreshold: String(productResult.data.lowStockThreshold ?? ''),
        shelfLocation: productResult.data.shelfLocation || '',
        emoji: productResult.data.emoji || '',
        accent: productResult.data.accent || '',
        origin: productResult.data.origin || '',
        description: productResult.data.description || '',
        image: productResult.data.image || '',
        sku: productResult.data.sku || '',
        barcode: productResult.data.barcode || '',
        isActive: productResult.data.isActive !== false
      });
    }
  }, [isEdit, productResult.data]);

  useEffect(() => {
    setImageStatus(form.image ? 'loading' : 'idle');
  }, [form.image]);

  const categories = categoriesResult.data || [];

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
    if (!PRODUCT_IMAGE_TYPES.includes(file.type)) {
      setUploadError('Choose a PNG, JPEG or WebP image.');
      return;
    }
    if (file.size > MAX_PRODUCT_IMAGE_BYTES) {
      setUploadError('Image must be 5 MB or smaller.');
      return;
    }
    setUploading(true);
    try {
      const dataUrl = await readProductImageAsDataUrl(file);
      updateField('image', dataUrl);
    } catch (err) {
      setUploadError(err.message);
    } finally {
      setUploading(false);
    }
  };

  const validate = () => {
    const nextErrors = {};
    if (!form.name.trim() || form.name.trim().length < 2) {
      nextErrors.name = 'Enter a product name (at least 2 characters).';
    }
    if (!form.category.trim()) nextErrors.category = 'Enter a product category.';
    if (!form.unit) nextErrors.unit = 'Choose a unit.';
    const price = Number(form.priceGhs);
    if (!form.priceGhs.trim() || !Number.isFinite(price) || price < 0) {
      nextErrors.priceGhs = 'Enter a valid price in GHS (0 or more).';
    }
    const imageError = validateProductImage(form.image, imageStatus);
    if (imageError) nextErrors.image = imageError;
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
        name: form.name.trim(),
        category: form.category.trim(),
        unit: form.unit,
        priceGhs: Number(form.priceGhs),
        stock: form.stock === '' ? undefined : Number(form.stock),
        reserved: form.reserved === '' ? undefined : Number(form.reserved),
        lowStockThreshold: form.lowStockThreshold === '' ? undefined : Number(form.lowStockThreshold),
        shelfLocation: form.shelfLocation,
        emoji: form.emoji,
        accent: form.accent,
        origin: form.origin,
        description: form.description,
        image: form.image,
        sku: form.sku,
        barcode: form.barcode,
        isActive: form.isActive
      };
      if (isEdit) {
        await updateAdminProduct(id, payload, demoToken);
        navigate('/admin/products', { state: { saved: 'updated' } });
      } else {
        await createAdminProduct(payload, demoToken);
        navigate('/admin/products', { state: { saved: 'created' } });
      }
    } catch (err) {
      const details = Array.isArray(err.details)
        ? ` (${err.details.map((item) => item.message || JSON.stringify(item)).join('; ')})`
        : err.details ? ` (${err.details})` : '';
      setActionError(`${err.message}${details}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isEdit && productResult.isLoading) {
    return (
      <div className="flex items-center gap-2 text-sm text-ink-muted">
        <Spinner label="Loading product" /> Loading product…
      </div>
    );
  }

  if (isEdit && productResult.error) {
    return (
      <Alert tone="error" title="Could not load the product">
        {productResult.error}
      </Alert>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
      <Link to="/admin/products" className="inline-flex items-center gap-1.5 text-xs font-bold text-ink-muted hover:text-brand-dark">
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        Back to products
      </Link>
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight text-ink">
          {isEdit ? 'Edit product' : 'Add product'}
        </h1>
        <p className="mt-1.5 text-sm text-ink-muted">
          Fields marked by the prototype are validated on the server as well.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        <Card className="p-6">
          <h2 className="text-lg font-extrabold text-ink">Product details</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="product-name" className="mb-1.5 block text-xs font-bold text-ink">
                Name
              </label>
              <input
                id="product-name"
                type="text"
                value={form.name}
                onChange={(event) => updateField('name', event.target.value)}
                className="h-11 w-full rounded-xl border border-surface-border bg-surface-alt px-3 text-sm font-semibold text-ink focus:border-brand focus:bg-surface-card"
              />
              {errors.name && <p className="mt-1 text-xs text-rose-700">{errors.name}</p>}
            </div>
            <div>
              <label htmlFor="product-category" className="mb-1.5 block text-xs font-bold text-ink">
                Category
              </label>
              <input
                id="product-category"
                type="text"
                list="admin-product-categories"
                value={form.category}
                onChange={(event) => updateField('category', event.target.value)}
                className="h-11 w-full rounded-xl border border-surface-border bg-surface-alt px-3 text-sm font-semibold text-ink focus:border-brand focus:bg-surface-card"
              />
              <datalist id="admin-product-categories">
                {categories.map((category) => (
                  <option key={category} value={category} />
                ))}
              </datalist>
              {errors.category && <p className="mt-1 text-xs text-rose-700">{errors.category}</p>}
            </div>
            <div>
              <label htmlFor="product-unit" className="mb-1.5 block text-xs font-bold text-ink">
                Unit
              </label>
              <input
                id="product-unit"
                type="text"
                list="product-units"
                value={form.unit}
                onChange={(event) => updateField('unit', event.target.value)}
                className="h-11 w-full rounded-xl border border-surface-border bg-surface-alt px-3 text-sm font-semibold text-ink focus:border-brand"
              />
              <datalist id="product-units">
                {UNIT_CHOICES.map((unit) => <option key={unit} value={unit} />)}
              </datalist>
            </div>
            <div>
              <label htmlFor="product-price" className="mb-1.5 block text-xs font-bold text-ink">
                Price (GHS)
              </label>
              <input
                id="product-price"
                type="number"
                min="0"
                step="0.01"
                value={form.priceGhs}
                onChange={(event) => updateField('priceGhs', event.target.value)}
                className="h-11 w-full rounded-xl border border-surface-border bg-surface-alt px-3 text-sm font-semibold text-ink focus:border-brand focus:bg-surface-card"
              />
              {errors.priceGhs && <p className="mt-1 text-xs text-rose-700">{errors.priceGhs}</p>}
            </div>
            <div>
              <label htmlFor="product-threshold" className="mb-1.5 block text-xs font-bold text-ink">Low-stock threshold</label>
              <input id="product-threshold" type="number" min="0" step="1" value={form.lowStockThreshold}
                onChange={(event) => updateField('lowStockThreshold', event.target.value)}
                className="h-11 w-full rounded-xl border border-surface-border bg-surface-alt px-3 text-sm font-semibold text-ink" />
            </div>
            <div>
              <label htmlFor="product-shelf" className="mb-1.5 block text-xs font-bold text-ink">Shelf location</label>
              <input id="product-shelf" type="text" value={form.shelfLocation}
                onChange={(event) => updateField('shelfLocation', event.target.value)}
                className="h-11 w-full rounded-xl border border-surface-border bg-surface-alt px-3 text-sm font-semibold text-ink" />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="product-stock" className="mb-1.5 block text-xs font-bold text-ink">
                Stock
              </label>
              <input
                id="product-stock"
                type="number"
                min="0"
                step="1"
                value={form.stock}
                onChange={(event) => updateField('stock', event.target.value)}
                className="h-11 w-full rounded-xl border border-surface-border bg-surface-alt px-3 text-sm font-semibold text-ink focus:border-brand focus:bg-surface-card"
              />
            </div>
            <div>
              <label htmlFor="product-reserved" className="mb-1.5 block text-xs font-bold text-ink">
                Reserved
              </label>
              <input
                id="product-reserved"
                type="number"
                min="0"
                step="1"
                value={form.reserved}
                onChange={(event) => updateField('reserved', event.target.value)}
                className="h-11 w-full rounded-xl border border-surface-border bg-surface-alt px-3 text-sm font-semibold text-ink focus:border-brand focus:bg-surface-card"
              />
            </div>
            <div>
              <label htmlFor="product-sku" className="mb-1.5 block text-xs font-bold text-ink">
                SKU
              </label>
              <input
                id="product-sku"
                type="text"
                value={form.sku}
                onChange={(event) => updateField('sku', event.target.value)}
                className="h-11 w-full rounded-xl border border-surface-border bg-surface-alt px-3 text-sm font-semibold text-ink focus:border-brand focus:bg-surface-card"
              />
            </div>
            <div>
              <label htmlFor="product-barcode" className="mb-1.5 block text-xs font-bold text-ink">
                Barcode
              </label>
              <input
                id="product-barcode"
                type="text"
                value={form.barcode}
                onChange={(event) => updateField('barcode', event.target.value)}
                inputMode="numeric"
                pattern="[0-9]{8,14}"
                placeholder="Leave blank to generate"
                className="h-11 w-full rounded-xl border border-surface-border bg-surface-alt px-3 text-sm font-semibold text-ink focus:border-brand focus:bg-surface-card"
              />
              <p className="mt-1 text-[11px] text-ink-muted">8–14 digits. A unique barcode is generated when blank.</p>
            </div>
            <div>
              <label htmlFor="product-emoji" className="mb-1.5 block text-xs font-bold text-ink">
                Emoji
              </label>
              <input
                id="product-emoji"
                type="text"
                value={form.emoji}
                onChange={(event) => updateField('emoji', event.target.value)}
                className="h-11 w-full rounded-xl border border-surface-border bg-surface-alt px-3 text-sm font-semibold text-ink focus:border-brand focus:bg-surface-card"
              />
            </div>
            <div>
              <label htmlFor="product-accent" className="mb-1.5 block text-xs font-bold text-ink">
                Accent
              </label>
              <input
                id="product-accent"
                type="text"
                value={form.accent}
                onChange={(event) => updateField('accent', event.target.value)}
                className="h-11 w-full rounded-xl border border-surface-border bg-surface-alt px-3 text-sm font-semibold text-ink focus:border-brand focus:bg-surface-card"
              />
            </div>
            <div>
              <label htmlFor="product-image" className="mb-1.5 block text-xs font-bold text-ink">
                Image
              </label>
              <input
                id="product-image"
                type="url"
                value={form.image.startsWith('data:') ? '' : form.image}
                onChange={(event) => updateField('image', event.target.value)}
                placeholder={form.image.startsWith('data:') ? 'Uploaded image selected' : 'https://example.com/product.jpg'}
                className="h-11 w-full rounded-xl border border-surface-border bg-surface-alt px-3 text-sm font-semibold text-ink focus:border-brand focus:bg-surface-card"
              />
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-surface-border bg-surface-card px-3 py-2 text-xs font-bold text-ink hover:border-brand">
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  {uploading ? 'Processing image…' : 'Upload image'}
                  <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleFileChange}
                    disabled={uploading} className="sr-only" aria-label="Upload product image" />
                </label>
                <span className="text-[11px] text-ink-muted">PNG, JPEG or WebP, max 5 MB. Images are resized before being stored.</span>
              </div>
              {uploadError && <p className="mt-1.5 text-xs font-semibold text-rose-700" role="alert">{uploadError}</p>}
              {errors.image && <p className="mt-1 text-xs text-rose-700">{errors.image}</p>}
              {form.image && (
                <div className="mt-3 overflow-hidden rounded-xl border border-surface-border bg-surface-alt">
                  {imageStatus === 'error' ? <p className="p-4 text-xs font-semibold text-rose-700" role="alert">Image failed to load. Check the URL or choose another image.</p> : (
                    <img src={form.image} alt="Product image preview" onLoad={() => setImageStatus('loaded')}
                      onError={() => setImageStatus('error')} className="max-h-48 w-full object-contain" />
                  )}
                  {form.image.startsWith('data:') && <button type="button" onClick={() => updateField('image', '')}
                    className="border-t border-surface-border px-3 py-2 text-xs font-bold text-rose-700 hover:underline">Remove uploaded image</button>}
                </div>
              )}
            </div>
            <div>
              <label htmlFor="product-origin" className="mb-1.5 block text-xs font-bold text-ink">
                Origin
              </label>
              <input
                id="product-origin"
                type="text"
                value={form.origin}
                onChange={(event) => updateField('origin', event.target.value)}
                className="h-11 w-full rounded-xl border border-surface-border bg-surface-alt px-3 text-sm font-semibold text-ink focus:border-brand focus:bg-surface-card"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="product-description" className="mb-1.5 block text-xs font-bold text-ink">
                Description
              </label>
              <textarea
                id="product-description"
                rows={3}
                value={form.description}
                onChange={(event) => updateField('description', event.target.value)}
                className="w-full rounded-xl border border-surface-border bg-surface-alt px-3 py-2 text-sm font-semibold text-ink focus:border-brand focus:bg-surface-card"
              />
            </div>
          </div>
          <label className="mt-4 flex items-center gap-2 text-sm font-semibold text-ink">
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(event) => updateField('isActive', event.target.checked)}
            />
            Product is active
          </label>
        </Card>

        {actionError && <Alert tone="error" title="Could not save the product">{actionError}</Alert>}

        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={isSubmitting || uploading}>
            <Save className="h-4 w-4" aria-hidden="true" />
            {isEdit ? 'Save changes' : 'Create product'}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => (isEdit ? navigate(`/admin/products/${id}`) : navigate('/admin/products'))}
          >
            Cancel
          </Button>
        </div>
      </form>
    </div>
  );
}
