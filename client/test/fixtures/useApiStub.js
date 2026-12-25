/** Test double for useApi that serves preloaded data during SSR smoke tests. */
export function useApi(loader) {
  const data = globalThis.__FASTY_API_DATA__?.[loader.name];
  return { data, isLoading: false, error: null, reload: async () => {} };
}
