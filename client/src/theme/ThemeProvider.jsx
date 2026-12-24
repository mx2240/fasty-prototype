import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { DEFAULT_THEME_ID, THEME_PRESETS, getThemePreset } from '../../../shared/themePresets.js';
import * as endpoints from '../api/endpoints.js';
import { applyThemeToDocument } from './themeUtils.js';

const ThemeContext = createContext(null);
const SESSION_KEY = 'fasty.demoToken';

export function ThemeProvider({ children }) {
  const [activeThemeId, setActiveThemeId] = useState(DEFAULT_THEME_ID);
  const [previewThemeId, setPreviewThemeId] = useState(null);
  const [presets, setPresets] = useState(Object.values(THEME_PRESETS));
  const [demoUser, setDemoUser] = useState(null);
  const [demoToken, setDemoToken] = useState(() => sessionStorage.getItem(SESSION_KEY) || '');
  const [demoUsers, setDemoUsers] = useState([]);
  const [demoAuthEnabled, setDemoAuthEnabled] = useState(true);
  const [demoAccessRequired, setDemoAccessRequired] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);

  const visibleThemeId = previewThemeId || activeThemeId;

  useEffect(() => {
    applyThemeToDocument(visibleThemeId);
  }, [visibleThemeId]);

  const refreshSession = useCallback(async (token) => {
    if (!token) {
      setDemoUser(null);
      return;
    }
    try {
      const { data } = await endpoints.getMe(token);
      setDemoUser(data);
    } catch {
      sessionStorage.removeItem(SESSION_KEY);
      setDemoToken('');
      setDemoUser(null);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      setIsLoading(true);
      setError(null);
      try {
        const [themeResult, demoConfig] = await Promise.all([
          endpoints.getTheme(),
          endpoints.getDemoConfig()
        ]);
        if (cancelled) return;

        setActiveThemeId(themeResult.data.active.themeId);
        setPresets(themeResult.data.presets || Object.values(THEME_PRESETS));
        setDemoAuthEnabled(demoConfig.data.enabled !== false);
        setDemoAccessRequired(Boolean(demoConfig.data.requiresAccessKey));
        const usersResult = demoConfig.data.enabled === false
          ? { data: [] }
          : await endpoints.getDemoUsers();
        if (cancelled) return;
        setDemoUsers(usersResult.data || []);
        await refreshSession(demoToken);
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }

    bootstrap();
    return () => {
      cancelled = true;
    };
    // Bootstrap once on mount; demoToken is read from sessionStorage initially.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshSession]);

  const previewTheme = useCallback((themeId) => {
    if (!THEME_PRESETS[themeId]) return;
    setPreviewThemeId(themeId === activeThemeId ? null : themeId);
  }, [activeThemeId]);

  const cancelPreview = useCallback(() => setPreviewThemeId(null), []);

  const saveTheme = useCallback(
    async (themeId) => {
      if (demoUser?.role !== 'admin') {
        throw new Error('Only an authorized administrator can save the theme.');
      }
      if (!demoToken) throw new Error('Select the demo administrator profile first.');

      const result = await endpoints.saveTheme(themeId, demoToken);
      setActiveThemeId(result.data.themeId);
      setPreviewThemeId(null);
      return result;
    },
    [demoUser, demoToken]
  );

  const loginAs = useCallback(async (email) => {
    let accessKey = '';
    if (demoAccessRequired) {
      accessKey = window.prompt('Enter the controlled demonstration access key')?.trim() || '';
      if (!accessKey) throw new Error('A demonstration access key is required.');
    }
    const result = await endpoints.demoLogin(email, accessKey);
    sessionStorage.setItem(SESSION_KEY, result.data.demoToken);
    setDemoToken(result.data.demoToken);
    setDemoUser(result.data.user);
    return result.data.user;
  }, [demoAccessRequired]);

  const logout = useCallback(async () => {
    if (demoToken) {
      try {
        await endpoints.demoLogout(demoToken);
      } catch {
        // Session may already be expired; clear locally anyway.
      }
    }
    sessionStorage.removeItem(SESSION_KEY);
    setDemoToken('');
    setDemoUser(null);
  }, [demoToken]);

  const value = useMemo(
    () => ({
      activeThemeId,
      previewThemeId,
      visibleThemeId,
      activePreset: getThemePreset(activeThemeId),
      visiblePreset: getThemePreset(visibleThemeId),
      presets,
      isPreviewing: Boolean(previewThemeId),
      isAdmin: demoUser?.role === 'admin',
      demoToken,
      demoUser,
      demoUsers,
      demoAuthEnabled,
      demoAccessRequired,
      isLoading,
      error,
      previewTheme,
      cancelPreview,
      saveTheme,
      loginAs,
      logout
    }),
    [
      activeThemeId,
      previewThemeId,
      visibleThemeId,
      presets,
      demoToken,
      demoUser,
      demoUsers,
      demoAuthEnabled,
      demoAccessRequired,
      isLoading,
      error,
      previewTheme,
      cancelPreview,
      saveTheme,
      loginAs,
      logout
    ]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useTheme must be used within a ThemeProvider');
  return context;
}
