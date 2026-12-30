import { useCallback, useEffect, useRef, useState } from 'react';

/** Small data-fetching hook for read-only endpoints. */
export function createRequestGate() {
  let inFlight = false;
  return {
    start() {
      if (inFlight) return false;
      inFlight = true;
      return true;
    },
    finish() {
      inFlight = false;
    }
  };
}

export function useApi(fetcher, deps = [], { pollInterval = 0 } = {}) {
  const [data, setData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [errorObject, setErrorObject] = useState(null);
  const dataRef = useRef(null);
  const requestGateRef = useRef(createRequestGate());

  const load = useCallback(async ({ background = false } = {}) => {
    if (!requestGateRef.current.start()) return;
    if (!background) {
      setIsLoading(true);
      setError(null);
      setErrorObject(null);
    }
    try {
      const result = await fetcher();
      dataRef.current = result.data;
      setData(result.data);
      setError(null);
      setErrorObject(null);
    } catch (err) {
      // Keep already loaded data visible during a temporary background failure,
      // but preserve the original status for session/ownership/conflict handling.
      if (!background || dataRef.current === null) {
        setError(err.message);
        setErrorObject(err);
      }
    } finally {
      if (!background) setIsLoading(false);
      requestGateRef.current.finish();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => {
    load({ background: false });
    if (!pollInterval) return undefined;
    const interval = window.setInterval(() => load({ background: true }), pollInterval);
    return () => window.clearInterval(interval);
  }, [load, pollInterval]);

  return {
    data,
    isLoading,
    error,
    errorObject,
    reload: () => load({ background: Boolean(pollInterval) })
  };
}
