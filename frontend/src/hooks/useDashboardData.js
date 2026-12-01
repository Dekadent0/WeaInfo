import { useEffect, useRef, useState } from 'react';
import { getLatest, getMeasurements } from '../services/api.js';

const REFRESH_MS = 5000;
const CHART_LIMIT = 50;

function emptyReading(loading) {
  return {
    measurement: null,
    series: [],
    loading,
    error: null,
    refreshError: null,
    stale: false,
    loaded: false,
  };
}

export function useStationDashboard(nodes) {
  const nodesRef = useRef(nodes);
  nodesRef.current = nodes;
  const nodeKey = nodes.map((node) => node.id).join('\n');
  const [readings, setReadings] = useState({});
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    const inFlight = new Set();
    const activeIds = new Set(nodesRef.current.map((node) => node.id));

    setReadings((current) => {
      const next = {};
      for (const node of nodesRef.current) {
        const previous = current[node.id];
        next[node.id] = previous
          ? { ...previous, loading: previous.loaded ? false : true }
          : emptyReading(true);
      }
      return next;
    });

    async function loadNode(node) {
      if (!activeIds.has(node.id) || inFlight.has(node.id)) return;
      inFlight.add(node.id);
      try {
        const [latest, history] = await Promise.all([
          getLatest(node.id, { signal: controller.signal }),
          getMeasurements(node.id, { limit: CHART_LIMIT, signal: controller.signal }),
        ]);
        if (cancelled) return;
        setReadings((current) => ({
          ...current,
          [node.id]: {
            measurement: latest,
            series: history.measurements,
            loading: false,
            error: null,
            refreshError: null,
            stale: false,
            loaded: true,
          },
        }));
      } catch (err) {
        if (cancelled || err.name === 'AbortError') return;
        setReadings((current) => {
          const previous = current[node.id];
          if (previous?.loaded) {
            return {
              ...current,
              [node.id]: {
                ...previous,
                loading: false,
                error: null,
                stale: true,
                refreshError: err.message,
              },
            };
          }
          return {
            ...current,
            [node.id]: {
              ...emptyReading(false),
              error: err.message,
            },
          };
        });
      } finally {
        inFlight.delete(node.id);
      }
    }

    function loadAll() {
      setNow(Date.now());
      for (const node of nodesRef.current) {
        loadNode(node);
      }
    }

    loadAll();
    const timer = setInterval(loadAll, REFRESH_MS);
    return () => {
      cancelled = true;
      controller.abort();
      clearInterval(timer);
    };
  }, [nodeKey]);

  return { readings, now };
}
