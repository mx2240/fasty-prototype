import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_THEME_ID, THEME_PRESETS, getThemePreset } from '../../../shared/themePresets.js';
import * as endpoints from '../api/endpoints.js';
import { applyThemeToDocument } from './themeUtils.js';

const ThemeContext = createContext(null);
const SESSION_KEY = 'fasty.demoToken';

export function requestDemoAccessKey(required, prompt = (message) => window.prompt(message)) {
  if (!required) return '';
  const accessKey = prompt('Enter the controlled demonstration access key')?.trim() || '';
  if (!accessKey) throw new Error('A demonstration access key is required.');
  return accessKey;
}

export async function loadDemoUsers({
  enabled,
  requiresAccessKey,
  prompt,
  getUsers = endpoints.getDemoUsers
}) {
  if (!enabled) return { users: [], accessKey: '' };
  const accessKey = requestDemoAccessKey(requiresAccessKey, prompt);
  const result = await getUsers(accessKey);
  return { users: result.data || [], accessKey };
}

export function ThemeProvider({ children }) {
  const [activeThemeId, setActiveThemeId] = useState(DEFAULT_THEME_ID);
  const [previewThemeId, setPreviewThemeId] = useState(null);
  const [presets, setPresets] = useState(Object.values(THEME_PRESETS));
  const [demoUser, setDemoUser] = useState(null);
  const [demoToken, setDemoToken] = useState(() => sessionStorage.getItem(SESSION_KEY) || '');
  const [demoUsers, setDemoUsers] = useState([]);
  // This key intentionally remains in React memory only. It is never persisted.
  const [demoAccessKey, setDemoAccessKey] = useState('');
  const [demoAuthEnabled, setDemoAuthEnabled] = useState(true);
  const [demoAccessRequired, setDemoAccessRequired] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const bootstrapStarted = useRef(false);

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
    if (bootstrapStarted.current) return undefined;
    bootstrapStarted.current = true;

    let cancelled = false;

    async function bootstrap() {
      setIsLoading(true);
      setError(null);
      try {
        const demoConfig = await endpoints.getDemoConfig();
        if (cancelled) return;

        const themeResult = await endpoints.getTheme();
        if (cancelled) return;

        setActiveThemeId(themeResult.data.active.themeId);
        setPresets(themeResult.data.presets || Object.values(THEME_PRESETS));
        setDemoAuthEnabled(demoConfig.data.enabled !== false);
        const requiresAccessKey = Boolean(demoConfig.data.requiresAccessKey);
        setDemoAccessRequired(requiresAccessKey);

        const profileResult = await loadDemoUsers({
          enabled: demoConfig.data.enabled !== false,
          requiresAccessKey,
          getUsers: endpoints.getDemoUsers
        });
        if (cancelled) return;
        setDemoAccessKey(profileResult.accessKey);
        setDemoUsers(profileResult.users);
        await refreshSession(demoToken);
      } catch (err) {
        if (!cancelled) {
          setDemoAccessKey('');
          setDemoUsers([]);
          setError(err.message);
        }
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
    let accessKey = demoAccessKey;
    if (demoAccessRequired && !accessKey) {
      accessKey = requestDemoAccessKey(true);
      setDemoAccessKey(accessKey);
    }
    const result = await endpoints.demoLogin(email, accessKey);
    sessionStorage.setItem(SESSION_KEY, result.data.demoToken);
    setDemoToken(result.data.demoToken);
    setDemoUser(result.data.user);
    return result.data.user;
  }, [demoAccessKey, demoAccessRequired]);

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
    setDemoAccessKey('');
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
