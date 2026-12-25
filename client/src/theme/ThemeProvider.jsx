import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore
} from 'react';
import { DEFAULT_THEME_ID, THEME_PRESETS, getThemePreset } from '../../../shared/themePresets.js';
import * as endpoints from '../api/endpoints.js';
import { createDemoAuthController } from './demoAuthController.js';
import { applyThemeToDocument } from './themeUtils.js';

export { requestDemoAccessKey, loadDemoUsers } from './demoAuthController.js';

const ThemeContext = createContext(null);

export function ThemeProvider({ children }) {
  const [activeThemeId, setActiveThemeId] = useState(DEFAULT_THEME_ID);
  const [previewThemeId, setPreviewThemeId] = useState(null);
  const [presets, setPresets] = useState(Object.values(THEME_PRESETS));
  // This key intentionally remains in React memory only. It is never persisted.
  const [, setDemoAccessKey] = useState('');
  const [controller] = useState(() =>
    createDemoAuthController({
      endpoints,
      prompt: (message) => window.prompt(message),
      storage: typeof sessionStorage !== 'undefined' ? sessionStorage : null,
      onAccessKeyChange: setDemoAccessKey
    })
  );
  const auth = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
    controller.getSnapshot
  );
  const [themeLoading, setThemeLoading] = useState(true);
  const [themeError, setThemeError] = useState(null);
  const mountedRef = useRef(true);
  const themePromiseRef = useRef(null);

  const visibleThemeId = previewThemeId || activeThemeId;

  useEffect(() => {
    applyThemeToDocument(visibleThemeId);
  }, [visibleThemeId]);

  useEffect(() => {
    mountedRef.current = true;
    // The controller deduplicates this call across StrictMode remounts and navigation.
    controller.bootstrap();

    if (!themePromiseRef.current) {
      themePromiseRef.current = endpoints
        .getTheme()
        .then((themeResult) => {
          if (!mountedRef.current) return;
          setActiveThemeId(themeResult.data.active.themeId);
          setPresets(themeResult.data.presets || Object.values(THEME_PRESETS));
        })
        .catch((err) => {
          if (!mountedRef.current) return;
          setThemeError(err?.message || 'Unable to load the active theme.');
        })
        .finally(() => {
          if (mountedRef.current) setThemeLoading(false);
        });
    }

    return () => {
      mountedRef.current = false;
    };
  }, [controller]);

  const previewTheme = useCallback((themeId) => {
    if (!THEME_PRESETS[themeId]) return;
    setPreviewThemeId(themeId === activeThemeId ? null : themeId);
  }, [activeThemeId]);

  const cancelPreview = useCallback(() => setPreviewThemeId(null), []);

  const saveTheme = useCallback(
    async (themeId) => {
      if (auth.demoUser?.role !== 'admin') {
        throw new Error('Only an authorized administrator can save the theme.');
      }
      if (!auth.demoToken) throw new Error('Select the demo administrator profile first.');

      const result = await endpoints.saveTheme(themeId, auth.demoToken);
      setActiveThemeId(result.data.themeId);
      setPreviewThemeId(null);
      return result;
    },
    [auth.demoUser, auth.demoToken]
  );

  const value = useMemo(
    () => ({
      activeThemeId,
      previewThemeId,
      visibleThemeId,
      activePreset: getThemePreset(activeThemeId),
      visiblePreset: getThemePreset(visibleThemeId),
      presets,
      isPreviewing: Boolean(previewThemeId),
      isAdmin: auth.demoUser?.role === 'admin',
      demoToken: auth.demoToken,
      demoUser: auth.demoUser,
      demoUsers: auth.demoUsers,
      demoAuthEnabled: auth.demoAuthEnabled,
      demoAccessRequired: auth.demoAccessRequired,
      isLoading: auth.isLoading || themeLoading,
      error: auth.error || themeError,
      previewTheme,
      cancelPreview,
      saveTheme,
      loginAs: controller.loginAs,
      logout: controller.logout
    }),
    [
      activeThemeId,
      previewThemeId,
      visibleThemeId,
      presets,
      auth.isLoading,
      auth.demoToken,
      auth.demoUser,
      auth.demoUsers,
      auth.demoAuthEnabled,
      auth.demoAccessRequired,
      auth.error,
      themeLoading,
      themeError,
      previewTheme,
      cancelPreview,
      saveTheme,
      controller
    ]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useTheme must be used within a ThemeProvider');
  return context;
}
