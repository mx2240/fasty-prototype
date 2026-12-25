export const DEMO_TOKEN_STORAGE_KEY = 'fasty.demoToken';

export function requestDemoAccessKey(required, prompt = (message) => window.prompt(message)) {
  if (!required) return '';
  const accessKey = prompt('Enter the controlled demonstration access key')?.trim() || '';
  if (!accessKey) throw new Error('A demonstration access key is required.');
  return accessKey;
}

export async function loadDemoUsers({ enabled, requiresAccessKey, prompt, getUsers }) {
  if (!enabled) return { users: [], accessKey: '' };
  const accessKey = requestDemoAccessKey(requiresAccessKey, prompt);
  const result = await getUsers(accessKey);
  return { users: result.data || [], accessKey };
}

export function isDemoAccessKeyRejected(error) {
  return Boolean(
    error &&
      error.status === 401 &&
      /access key/i.test(String(error.message || ''))
  );
}

/**
 * Holds the demo access key in the active React application's memory only.
 * The key is never written to storage, cookies or environment variables.
 */
export function createDemoAuthController({
  endpoints,
  prompt = (message) => window.prompt(message),
  storage = typeof sessionStorage !== 'undefined' ? sessionStorage : null,
  onAccessKeyChange = () => {}
}) {
  const readToken = () => {
    try {
      return storage?.getItem(DEMO_TOKEN_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  };

  const writeToken = (token) => {
    try {
      if (!storage) return;
      if (token) storage.setItem(DEMO_TOKEN_STORAGE_KEY, token);
      else storage.removeItem(DEMO_TOKEN_STORAGE_KEY);
    } catch {
      // Storage can be unavailable in private modes; the in-memory token still works.
    }
  };

  let state = {
    demoUser: null,
    demoToken: readToken(),
    demoUsers: [],
    demoAccessKey: '',
    demoAuthEnabled: true,
    demoAccessRequired: false,
    isLoading: true,
    error: null
  };

  const listeners = new Set();
  let bootstrapPromise = null;
  let accessKeyPromise = null;
  let generation = 0;

  const getSnapshot = () => state;

  const subscribe = (listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };

  const emit = (patch) => {
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };

  const applyAccessKey = (key) => {
    const nextKey = key || '';
    if (state.demoAccessKey !== nextKey) {
      emit({ demoAccessKey: nextKey });
    }
    onAccessKeyChange(nextKey);
  };

  const clearAccessKey = () => applyAccessKey('');

  const handleAccessFailure = (error, { anyUnauthorized = false } = {}) => {
    if (isDemoAccessKeyRejected(error) || (anyUnauthorized && error?.status === 401)) {
      clearAccessKey();
      return true;
    }
    return false;
  };

  /**
   * Returns the in-memory access key, prompting at most once for concurrent callers.
   * The key is stored immediately after a successful prompt, before any API request.
   */
  const ensureAccessKey = async (required) => {
    if (!required) return '';
    if (state.demoAccessKey) return state.demoAccessKey;
    if (!accessKeyPromise) {
      const promptGeneration = generation;
      const pending = Promise.resolve()
        .then(() => requestDemoAccessKey(true, prompt))
        .then((key) => {
          if (promptGeneration !== generation) {
            throw new Error('A demonstration access key is required.');
          }
          applyAccessKey(key);
          return key;
        });
      accessKeyPromise = pending;
      pending
        .finally(() => {
          if (accessKeyPromise === pending) accessKeyPromise = null;
        })
        .catch(() => {});
    }
    return accessKeyPromise;
  };

  const refreshSession = async (token = state.demoToken) => {
    if (!token) {
      emit({ demoUser: null });
      return null;
    }
    try {
      const { data } = await endpoints.getMe(token);
      if (state.demoToken === token) {
        emit({ demoUser: data, error: state.error ? null : state.error });
      }
      return data;
    } catch (error) {
      if (error?.status === 401) {
        // The demo profile session expired or is invalid. Keep the access key.
        writeToken('');
        emit({ demoToken: '', demoUser: null });
      } else if (state.demoToken === token) {
        // Temporary network/API failure: keep token, profile and access key.
        emit({ error: error?.message || 'Unable to refresh the demo session.' });
      }
      return null;
    }
  };

  const bootstrap = () => {
    if (bootstrapPromise) return bootstrapPromise;

    bootstrapPromise = (async () => {
      emit({ isLoading: true, error: null });
      try {
        const demoConfig = await endpoints.getDemoConfig();
        const config = demoConfig?.data || {};
        const enabled = config.enabled !== false;
        const requiresAccessKey = Boolean(config.requiresAccessKey);
        emit({ demoAuthEnabled: enabled, demoAccessRequired: requiresAccessKey });

        if (enabled) {
          const accessKey = requiresAccessKey ? await ensureAccessKey(true) : '';
          try {
            const usersResult = await endpoints.getDemoUsers(accessKey);
            emit({ demoUsers: usersResult?.data || [] });
          } catch (error) {
            // demo-users is guarded only by DEMO_ACCESS_KEY, so 401 means rejection.
            handleAccessFailure(error, { anyUnauthorized: true });
            throw error;
          }
        } else {
          emit({ demoUsers: [] });
        }

        await refreshSession(state.demoToken);
      } catch (error) {
        if (!handleAccessFailure(error)) {
          // Preserve any key already held in memory on transient/other failures.
        }
        emit({ error: error?.message || 'Unable to start the demo session.' });
      } finally {
        emit({ isLoading: false });
      }
    })();

    return bootstrapPromise;
  };

  const loginAs = async (email) => {
    const accessKey = state.demoAccessRequired ? await ensureAccessKey(true) : '';
    try {
      const result = await endpoints.demoLogin(email, accessKey);
      const demoToken = result?.data?.demoToken || '';
      writeToken(demoToken);
      emit({ demoToken, demoUser: result?.data?.user || null, error: null });
      return result?.data?.user;
    } catch (error) {
      handleAccessFailure(error);
      throw error;
    }
  };

  const logout = async () => {
    const token = state.demoToken;
    if (token) {
      try {
        await endpoints.demoLogout(token);
      } catch {
        // Session may already be expired; clear locally anyway.
      }
    }
    generation += 1;
    accessKeyPromise = null;
    writeToken('');
    clearAccessKey();
    emit({ demoToken: '', demoUser: null, error: null });
  };

  return {
    getSnapshot,
    subscribe,
    bootstrap,
    refreshSession,
    loginAs,
    logout
  };
}
