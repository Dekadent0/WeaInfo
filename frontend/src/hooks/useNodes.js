import { useEffect, useState } from 'react';
import { getNodes } from '../services/api.js';

export function useNodes() {
  const [nodes, setNodes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    getNodes({ signal: controller.signal })
      .then((data) => {
        if (cancelled) return;
        setNodes(data.nodes);
        setError(null);
      })
      .catch((err) => {
        if (cancelled || err.name === 'AbortError') return;
        setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, []);

  return { nodes, loading, error };
}
