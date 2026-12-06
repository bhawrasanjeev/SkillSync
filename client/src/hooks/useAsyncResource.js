import { useCallback, useEffect, useState } from 'react';

/**
 * Manage abort-safe async API loading, unavailable (404/400), error, and retry states.
 */
export function useAsyncResource(fetcher, deps = []) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState({
    status: 'loading',
    data: null,
    error: null,
  });

  const retry = useCallback(() => {
    setAttempt((prev) => prev + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: 'loading', data: null, error: null });

    Promise.resolve()
      .then(() => fetcher(controller.signal))
      .then((data) => {
        if (!controller.signal.aborted) {
          setState({ status: 'success', data, error: null });
        }
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') {
          return;
        }
        const nextStatus =
          error?.status === 404 || error?.status === 400 ? 'unavailable' : 'error';
        setState({ status: nextStatus, data: null, error });
      });

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt, ...deps]);

  return { ...state, retry };
}
