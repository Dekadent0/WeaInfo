import { useEffect, useRef, useState } from 'react';
import { getChart } from '../services/api.js';
import { chartRefreshMs } from '../services/chartView.js';

export function useChartData({ nodeIds, metric, range, enabled = true }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(enabled && nodeIds.length > 0);
  const nodeIdsRef = useRef(nodeIds);
  nodeIdsRef.current = nodeIds;
  const key = `${metric}|${range}|${nodeIds.join(',')}`;

  useEffect(() => {
    if (!enabled || nodeIdsRef.current.length === 0) {
      setData(null);
      setError(null);
      setLoading(false);
      return undefined;
    }

    const controller = new AbortController();
    let cancelled = false;
    let inFlight = false;
    let sawData = false;

    async function load(initial) {
      if (inFlight) return;
      inFlight = true;
      try {
        const next = await getChart({
          nodeIds: nodeIdsRef.current,
          metric,
          range,
          signal: controller.signal,
        });
        if (cancelled) return;
        sawData = true;
        setData(next);
        setError(null);
      } catch (err) {
        if (cancelled || err.name === 'AbortError') return;
        if (initial || !sawData) setError(err.message);
      } finally {
        inFlight = false;
        if (!cancelled) setLoading(false);
      }
    }

    setLoading(true);
    setError(null);
    load(true);
    const timer = setInterval(() => load(false), chartRefreshMs(range));
    return () => {
      cancelled = true;
      controller.abort();
      clearInterval(timer);
    };
  }, [enabled, key, metric, range]);

  return { data, error, loading };
}
