/**
 * Shared theme presets for FASTY.
 * Colours are stored as space-separated RGB channels so CSS variables can be
 * consumed by Tailwind with the `<alpha-value>` opacity modifier.
 */
export const THEME_PRESETS = {
  'fasty-pink': {
    id: 'fasty-pink',
    name: 'FASTY Pink',
    description: 'Our signature bright pink and crisp white identity.',
    swatch: '#EC4899',
    tokens: {
      'brand-primary-rgb': '236 72 153',
      'brand-primary-dark-rgb': '190 24 93',
      'brand-primary-soft-rgb': '253 242 248',
      'brand-accent-rgb': '244 63 94',
      'brand-on-primary-rgb': '255 255 255',
      'brand-bg-rgb': '255 255 255',
      'brand-surface-rgb': '255 255 255',
      'brand-surface-alt-rgb': '255 247 251',
      'brand-border-rgb': '251 207 232',
      'brand-text-rgb': '31 41 55',
      'brand-muted-rgb': '107 114 128'
    }
  },
  'fresh-green': {
    id: 'fresh-green',
    name: 'Fresh Green',
    description: 'Farm-fresh greens with a clean, crisp palette.',
    swatch: '#16A34A',
    tokens: {
      'brand-primary-rgb': '22 163 74',
      'brand-primary-dark-rgb': '21 128 61',
      'brand-primary-soft-rgb': '240 253 244',
      'brand-accent-rgb': '132 204 22',
      'brand-on-primary-rgb': '255 255 255',
      'brand-bg-rgb': '255 255 255',
      'brand-surface-rgb': '255 255 255',
      'brand-surface-alt-rgb': '245 253 247',
      'brand-border-rgb': '187 247 208',
      'brand-text-rgb': '31 41 55',
      'brand-muted-rgb': '107 114 128'
    }
  },
  'ocean-blue': {
    id: 'ocean-blue',
    name: 'Ocean Blue',
    description: 'Calm, dependable blue for everyday essentials.',
    swatch: '#0284C7',
    tokens: {
      'brand-primary-rgb': '2 132 199',
      'brand-primary-dark-rgb': '3 105 161',
      'brand-primary-soft-rgb': '240 249 255',
      'brand-accent-rgb': '6 182 212',
      'brand-on-primary-rgb': '255 255 255',
      'brand-bg-rgb': '255 255 255',
      'brand-surface-rgb': '255 255 255',
      'brand-surface-alt-rgb': '244 250 255',
      'brand-border-rgb': '186 230 253',
      'brand-text-rgb': '31 41 55',
      'brand-muted-rgb': '107 114 128'
    }
  },
  'royal-purple': {
    id: 'royal-purple',
    name: 'Royal Purple',
    description: 'A bold, premium violet for a distinctive storefront.',
    swatch: '#7C3AED',
    tokens: {
      'brand-primary-rgb': '124 58 237',
      'brand-primary-dark-rgb': '91 33 182',
      'brand-primary-soft-rgb': '245 243 255',
      'brand-accent-rgb': '217 70 239',
      'brand-on-primary-rgb': '255 255 255',
      'brand-bg-rgb': '255 255 255',
      'brand-surface-rgb': '255 255 255',
      'brand-surface-alt-rgb': '250 247 255',
      'brand-border-rgb': '221 214 254',
      'brand-text-rgb': '31 41 55',
      'brand-muted-rgb': '107 114 128'
    }
  }
};

export const DEFAULT_THEME_ID = 'fasty-pink';
export const THEME_IDS = Object.keys(THEME_PRESETS);

export function getThemePreset(themeId) {
  return THEME_PRESETS[themeId] || THEME_PRESETS[DEFAULT_THEME_ID];
}

export function themeTokensToCssVars(tokens) {
  return Object.fromEntries(
    Object.entries(tokens).map(([key, value]) => [`--${key}`, value])
  );
}
