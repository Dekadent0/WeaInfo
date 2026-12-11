import { useEffect, useState } from 'react';
import { getNodes } from '../services/api.js';

export function useNodes() {
  const [nodes, setNodes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    let loaded = false;

    async function load() {
      try {
        const data = await getNodes({ signal: controller.signal });
        if (cancelled) return;
        setNodes(data.nodes);
        setError(null);
        loaded = true;
      } catch (err) {
        if (cancelled || err.name === 'AbortError') return;
        if (!loaded) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    const timer = setInterval(load, 5000);
    return () => {
      cancelled = true;
      controller.abort();
      clearInterval(timer);
    };
  }, []);

  return { nodes, loading, error };
}
