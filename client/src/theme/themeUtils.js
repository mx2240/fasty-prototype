import { getThemePreset, themeTokensToCssVars } from '../../../shared/themePresets.js';

/** Applies a preset's CSS custom properties to the document root. */
export function applyThemeToDocument(themeId) {
  const preset = getThemePreset(themeId);
  const root = document.documentElement;

  root.dataset.theme = preset.id;
  for (const [property, value] of Object.entries(themeTokensToCssVars(preset.tokens))) {
    root.style.setProperty(property, value);
  }

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', preset.swatch);

  return preset;
}
