import { useEffect, useState } from 'react';
import { getLatest, getMeasurements } from '../services/api.js';

const REFRESH_MS = 5000;
const CHART_LIMIT = 50;

export function useDashboardData(nodeId) {
  const [activeNodeId, setActiveNodeId] = useState(nodeId);
  const [measurement, setMeasurement] = useState(null);
  const [series, setSeries] = useState([]);
  const [loading, setLoading] = useState(Boolean(nodeId));
  const [error, setError] = useState(null);
  const [refreshError, setRefreshError] = useState(null);
  const [stale, setStale] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  if (nodeId !== activeNodeId) {
    setActiveNodeId(nodeId);
    setMeasurement(null);
    setSeries([]);
    setLoading(Boolean(nodeId));
    setError(null);
    setRefreshError(null);
    setStale(false);
  }

  useEffect(() => {
    if (!nodeId) return undefined;

    const controller = new AbortController();
    let cancelled = false;
    let inFlight = false;
    let loaded = false;

    async function load() {
      if (inFlight) return;
      inFlight = true;
      setNow(Date.now());
      try {
        const [latest, history] = await Promise.all([
          getLatest(nodeId, { signal: controller.signal }),
          getMeasurements(nodeId, { limit: CHART_LIMIT, signal: controller.signal }),
        ]);
        if (cancelled) return;
        loaded = true;
        setMeasurement(latest);
        setSeries(history.measurements);
        setStale(false);
        setError(null);
        setRefreshError(null);
        setLoading(false);
      } catch (err) {
        if (cancelled || err.name === 'AbortError') return;
        if (loaded) {
          setStale(true);
          setRefreshError(err.message);
          setLoading(false);
        } else {
          setError(err.message);
          setLoading(false);
        }
      } finally {
        inFlight = false;
      }
    }

    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      cancelled = true;
      controller.abort();
      clearInterval(timer);
    };
  }, [nodeId]);

  return { measurement, series, loading, error, refreshError, stale, now };
}
