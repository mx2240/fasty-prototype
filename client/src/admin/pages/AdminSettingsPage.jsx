import { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { getAdminSettings, updateAdminSettings } from '../../api/endpoints.js';
import { useApi } from '../../hooks/useApi.js';
import { useTheme } from '../../theme/ThemeProvider.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Card } from '../../components/ui/Card.jsx';

const EMPTY_FORM = {
  storeName: '',
  deliveryFeeGhs: '',
  isOpen: true
};

export function AdminSettingsPage() {
  const { demoToken } = useTheme();
  const settingsResult = useApi(() => getAdminSettings(demoToken), [demoToken]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [actionError, setActionError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (settingsResult.data) {
      setForm({
        storeName: settingsResult.data.storeName || '',
        deliveryFeeGhs: String(settingsResult.data.deliveryFeeGhs ?? ''),
        isOpen: settingsResult.data.isOpen !== false
      });
    }
  }, [settingsResult.data]);

  const updateField = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const save = async () => {
    setActionError('');
    const nextErrors = {};
    if (!form.storeName.trim()) nextErrors.storeName = 'Enter a store name.';
    const fee = Number(form.deliveryFeeGhs);
    if (form.deliveryFeeGhs.trim() === '' || !Number.isFinite(fee) || fee < 0) {
      nextErrors.deliveryFeeGhs = 'Enter a valid delivery fee (0 or more).';
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setIsSubmitting(true);
    try {
      await updateAdminSettings(
        {
          storeName: form.storeName.trim(),
          deliveryFeeGhs: Number(form.deliveryFeeGhs),
          isOpen: form.isOpen
        },
        demoToken
      );
      await settingsResult.reload();
    } catch (err) {
      setActionError(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6">
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight text-ink">Settings</h1>
        <p className="mt-1.5 text-sm text-ink-muted">
          Demo settings are stored in the prototype only.
        </p>
      </div>

      {settingsResult.isLoading ? (
        <div className="flex items-center gap-2 text-sm text-ink-muted">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-brand/25 border-t-brand" />
          Loading settings…
        </div>
      ) : settingsResult.error ? (
        <Alert tone="error" title="Could not load settings">
          {settingsResult.error}
        </Alert>
      ) : (
        <Card className="p-6">
          <h2 className="text-lg font-extrabold text-ink">Store settings</h2>
          <p className="mt-1 text-xs text-ink-muted">
            Demo settings — not production configuration.
          </p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="settings-store-name" className="mb-1.5 block text-xs font-bold text-ink">
                Store name
              </label>
              <input
                id="settings-store-name"
                type="text"
                value={form.storeName}
                onChange={(event) => updateField('storeName', event.target.value)}
                className="h-11 w-full rounded-xl border border-surface-border bg-surface-alt px-3 text-sm font-semibold text-ink focus:border-brand focus:bg-surface-card"
              />
              {errors.storeName && <p className="mt-1 text-xs text-rose-700">{errors.storeName}</p>}
            </div>
            <div>
              <label htmlFor="settings-currency" className="mb-1.5 block text-xs font-bold text-ink">
                Currency
              </label>
              <input
                id="settings-currency"
                type="text"
                value="GHS"
                readOnly
                className="h-11 w-full rounded-xl border border-surface-border bg-surface-alt px-3 text-sm font-semibold text-ink"
              />
              <p className="mt-1 text-xs text-ink-muted">Currency is fixed at GHS for this prototype.</p>
            </div>
            <div>
              <label htmlFor="settings-delivery-fee" className="mb-1.5 block text-xs font-bold text-ink">
                Delivery fee (GHS)
              </label>
              <input
                id="settings-delivery-fee"
                type="number"
                min="0"
                step="0.01"
                value={form.deliveryFeeGhs}
                onChange={(event) => updateField('deliveryFeeGhs', event.target.value)}
                className="h-11 w-full rounded-xl border border-surface-border bg-surface-alt px-3 text-sm font-semibold text-ink focus:border-brand focus:bg-surface-card"
              />
              {errors.deliveryFeeGhs && <p className="mt-1 text-xs text-rose-700">{errors.deliveryFeeGhs}</p>}
            </div>
            <div>
              <label className="flex items-center gap-2 text-sm font-semibold text-ink">
                <input
                  type="checkbox"
                  checked={form.isOpen}
                  onChange={(event) => updateField('isOpen', event.target.checked)}
                />
                Store is open
              </label>
            </div>
          </div>
          {actionError && <Alert tone="error" title="Could not save settings">{actionError}</Alert>}
          <div className="mt-5">
            <Button type="button" onClick={save} disabled={isSubmitting}>
              <Save className="h-4 w-4" aria-hidden="true" />
              Save settings
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}
