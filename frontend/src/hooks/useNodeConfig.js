import { useEffect, useState } from 'react';
import { getNodeConfig } from '../services/api.js';

const REFRESH_MS = 5000;

export function useNodeConfig(nodeId) {
  const [config, setConfig] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!nodeId) return undefined;
    const controller = new AbortController();
    let cancelled = false;

    async function load({ initial }) {
      try {
        const next = await getNodeConfig(nodeId, { signal: controller.signal });
        if (cancelled) return;
        setConfig(next);
        setError(null);
      } catch (err) {
        if (cancelled || err.name === 'AbortError') return;
        if (initial) setError(err.message);
      } finally {
        if (!cancelled && initial) setLoading(false);
      }
    }

    setLoading(true);
    setConfig(null);
    load({ initial: true });
    const timer = setInterval(() => load({ initial: false }), REFRESH_MS);
    return () => {
      cancelled = true;
      controller.abort();
      clearInterval(timer);
    };
  }, [nodeId]);

  return {
    config,
    loading,
    error,
    replaceConfig(next) {
      setConfig(next);
      setError(null);
    },
  };
}
