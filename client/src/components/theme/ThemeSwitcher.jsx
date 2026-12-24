import { useState } from 'react';
import { Check, Eye, Lock, Palette, RotateCcw, Save, ShieldCheck } from 'lucide-react';
import { useTheme } from '../../theme/ThemeProvider.jsx';
import { Alert } from '../ui/Alert.jsx';
import { Button } from '../ui/Button.jsx';
import { Card } from '../ui/Card.jsx';

export function ThemeSwitcher() {
  const {
    presets,
    activeThemeId,
    visibleThemeId,
    isPreviewing,
    isAdmin,
    demoUser,
    demoUsers,
    previewTheme,
    cancelPreview,
    saveTheme,
    loginAs
  } = useTheme();

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const activePreset = presets.find((preset) => preset.id === activeThemeId);
  const visiblePreset = presets.find((preset) => preset.id === visibleThemeId);

  const handleSave = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const result = await saveTheme(visibleThemeId);
      setFeedback({ tone: 'success', text: result.message });
    } catch (err) {
      setFeedback({ tone: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const handleAdminLogin = async () => {
    const admin = demoUsers.find((user) => user.role === 'admin');
    if (!admin) return;
    setBusy(true);
    setFeedback(null);
    try {
      await loginAs(admin.email);
      setFeedback({ tone: 'info', text: `Signed in as ${admin.name}. You can now save a theme.` });
    } catch (err) {
      setFeedback({ tone: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="p-6 sm:p-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="mb-2 flex items-center gap-2 text-brand">
            <Palette className="h-5 w-5" aria-hidden="true" />
            <span className="text-xs font-bold uppercase tracking-[0.16em]">Theme Studio</span>
          </div>
          <h2 className="text-2xl font-extrabold tracking-tight text-ink">
            Make FASTY feel like yours
          </h2>
          <p className="mt-1.5 max-w-2xl text-sm text-ink-muted">
            Preview any preset across the whole interface instantly. Saving the active theme is
            restricted to an authorized administrator and persists to the API.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-lg bg-surface-alt px-3 py-1.5 text-xs font-semibold text-ink-muted">
            Saved: <span className="text-ink">{activePreset?.name}</span>
          </span>
          {isPreviewing && (
            <span className="rounded-lg bg-brand-soft px-3 py-1.5 text-xs font-semibold text-brand-dark">
              Previewing: {visiblePreset?.name}
            </span>
          )}
        </div>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {presets.map((preset) => {
          const isVisible = preset.id === visibleThemeId;
          const isActive = preset.id === activeThemeId;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => {
                setFeedback(null);
                previewTheme(preset.id);
              }}
              aria-pressed={isVisible}
              className={`group flex flex-col rounded-2xl border p-4 text-left transition-all duration-150 hover:-translate-y-0.5 ${
                isVisible
                  ? 'border-brand bg-brand-soft/60 shadow-card'
                  : 'border-surface-border bg-surface-card hover:border-brand/50'
              }`}
            >
              <div className="flex items-center justify-between">
                <span
                  className="h-9 w-9 rounded-xl shadow-soft"
                  style={{ backgroundColor: preset.swatch }}
                  aria-hidden="true"
                />
                {isVisible ? (
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand text-brand-on">
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                ) : (
                  <Eye className="h-4 w-4 text-ink-muted opacity-0 transition-opacity group-hover:opacity-100" aria-hidden="true" />
                )}
              </div>
              <p className="mt-4 text-sm font-bold text-ink">{preset.name}</p>
              <p className="mt-1 text-xs leading-relaxed text-ink-muted">{preset.description}</p>
              <div className="mt-3 flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-brand" />
                <span className="h-2.5 w-2.5 rounded-full bg-brand-accent" />
                <span className="h-2.5 w-2.5 rounded-full bg-brand-soft ring-1 ring-surface-border" />
                {isActive && (
                  <span className="ml-auto text-[10px] font-bold uppercase tracking-wider text-brand">
                    Active
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      <div className="mt-6 flex flex-col gap-3 border-t border-surface-border pt-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
          {isAdmin ? (
            <>
              <ShieldCheck className="h-4 w-4 text-brand" aria-hidden="true" />
              <span>
                Authorized as <strong className="text-ink">{demoUser.name}</strong>
              </span>
            </>
          ) : (
            <>
              <Lock className="h-4 w-4 text-brand" aria-hidden="true" />
              <span>Anyone can preview; only an administrator can save.</span>
              <Button
                variant="secondary"
                size="sm"
                onClick={handleAdminLogin}
                disabled={busy}
                className="ml-1"
              >
                Use demo admin profile
              </Button>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          {isPreviewing && (
            <Button variant="outline" size="sm" onClick={() => { cancelPreview(); setFeedback(null); }}>
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset preview
            </Button>
          )}
          <Button
            size="sm"
            onClick={handleSave}
            disabled={busy || (!isPreviewing && visibleThemeId === activeThemeId)}
          >
            <Save className="h-3.5 w-3.5" aria-hidden="true" />
            {busy ? 'Saving…' : `Save ${visiblePreset?.name}`}
          </Button>
        </div>
      </div>

      {feedback && (
        <Alert tone={feedback.tone} className="mt-4">
          {feedback.text}
        </Alert>
      )}
    </Card>
  );
}
