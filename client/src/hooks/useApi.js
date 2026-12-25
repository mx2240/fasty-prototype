import { useCallback, useEffect, useState } from 'react';

/** Small data-fetching hook for read-only endpoints. */
export function useApi(fetcher, deps = [], { pollInterval = 0 } = {}) {
  const [data, setData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const result = await fetcher();
      setData(result.data);
    } catch (err) {
      setError(err.message);
    } finally {
      setIsLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => {
    load();
    if (!pollInterval) return undefined;
    const interval = window.setInterval(load, pollInterval);
    return () => window.clearInterval(interval);
  }, [load, pollInterval]);

  return { data, isLoading, error, reload: load };
}
