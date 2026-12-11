import { useEffect, useRef, useState } from 'react';
import { getMeasurements } from '../services/api.js';

const REFRESH_MS = 5000;
const PAGE_SIZE = 50;

function compareMeasurementsDesc(a, b) {
  const timeDelta = new Date(b.receivedAt).getTime() - new Date(a.receivedAt).getTime();
  if (timeDelta !== 0) return timeDelta;
  if (a.id.length !== b.id.length) return b.id.length - a.id.length;
  if (a.id === b.id) return 0;
  return a.id < b.id ? 1 : -1;
}

export function mergeReadings(existing, incoming) {
  const byId = new Map(existing.map((reading) => [reading.id, reading]));
  for (const reading of incoming) {
    byId.set(reading.id, reading);
  }
  return [...byId.values()].sort(compareMeasurementsDesc);
}

function sameReadings(current, merged) {
  if (current.length !== merged.length) return false;
  for (let index = 0; index < current.length; index += 1) {
    if (current[index].id !== merged[index].id) return false;
  }
  return true;
}

export function useMeasurementHistory(nodeId, { from = null, to = null } = {}) {
  const [readings, setReadings] = useState([]);
  const [nextCursor, setNextCursor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [error, setError] = useState(null);
  const [refreshError, setRefreshError] = useState(null);
  const [olderError, setOlderError] = useState(null);
  const cursorRef = useRef(null);
  const hasLoadedRef = useRef(false);
  const loadingOlderRef = useRef(false);
  const aliveRef = useRef(true);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    aliveRef.current = true;
    let inFlight = false;
    hasLoadedRef.current = false;
    cursorRef.current = null;

    async function refresh() {
      if (inFlight) return;
      inFlight = true;
      try {
        const page = await getMeasurements(nodeId, {
          limit: PAGE_SIZE,
          from,
          to,
          signal: controller.signal,
        });
        if (cancelled) return;
        if (!hasLoadedRef.current) {
          setReadings(page.measurements);
          cursorRef.current = page.nextCursor;
          setNextCursor(page.nextCursor);
          hasLoadedRef.current = true;
          setError(null);
        } else {
          setReadings((current) => {
            const merged = mergeReadings(current, page.measurements);
            return sameReadings(current, merged) ? current : merged;
          });
          setRefreshError(null);
        }
        setLoading(false);
      } catch (err) {
        if (cancelled || err.name === 'AbortError') return;
        if (hasLoadedRef.current) setRefreshError(err.message);
        else setError(err.message);
        setLoading(false);
      } finally {
        inFlight = false;
      }
    }

    setLoading(true);
    setError(null);
    setRefreshError(null);
    setOlderError(null);
    setReadings([]);
    setNextCursor(null);
    refresh();
    const timer = setInterval(refresh, REFRESH_MS);

    return () => {
      cancelled = true;
      aliveRef.current = false;
      controller.abort();
      clearInterval(timer);
    };
  }, [nodeId, from, to]);

  async function loadOlder() {
    if (!cursorRef.current || loadingOlderRef.current) return;
    loadingOlderRef.current = true;
    setLoadingOlder(true);
    setOlderError(null);
    try {
      const page = await getMeasurements(nodeId, {
        limit: PAGE_SIZE,
        cursor: cursorRef.current,
        from,
        to,
      });
      if (!aliveRef.current) return;
      setReadings((current) => mergeReadings(current, page.measurements));
      cursorRef.current = page.nextCursor;
      setNextCursor(page.nextCursor);
    } catch (err) {
      if (aliveRef.current) setOlderError(err.message);
    } finally {
      loadingOlderRef.current = false;
      if (aliveRef.current) setLoadingOlder(false);
    }
  }

  return {
    readings,
    nextCursor,
    loading,
    loadingOlder,
    error,
    refreshError,
    olderError,
    loadOlder,
  };
}
