import { useLayoutEffect, useRef } from 'react';
import { useMeasurementHistory } from '../hooks/useMeasurementHistory.js';
import { formatBatteryVolts, formatNumber, formatReceivedAt } from '../services/format.js';

export default function HistoryColumn({ node }) {
  const {
    readings,
    nextCursor,
    loading,
    loadingOlder,
    error,
    refreshError,
    olderError,
    loadOlder,
  } = useMeasurementHistory(node.id);
  const listRef = useRef(null);
  const metricsRef = useRef(null);

  function handleScroll() {
    const element = listRef.current;
    const metrics = metricsRef.current;
    if (!element || !metrics) return;
    metrics.scrollTop = element.scrollTop;
  }

  useLayoutEffect(() => {
    const element = listRef.current;
    if (!element) return;

    const firstId = readings[0]?.id ?? null;
    const previous = metricsRef.current;
    if (
      previous
      && previous.firstId
      && firstId
      && firstId !== previous.firstId
      && previous.scrollTop > 2
    ) {
      const delta = element.scrollHeight - previous.scrollHeight;
      if (delta > 0) {
        element.scrollTop = previous.scrollTop + delta;
      }
    }

    metricsRef.current = {
      firstId,
      scrollTop: element.scrollTop,
      scrollHeight: element.scrollHeight,
    };
  }, [readings]);

  return (
    <section className="history-column">
      <h2>{node.name}</h2>
      <p className="device-type">{node.deviceType}</p>

      {refreshError ? (
        <p className="banner" role="status">
          Could not check for new readings. Previously loaded readings are still shown.
          {` ${refreshError}`}
        </p>
      ) : null}

      {loading ? <p>Loading readings…</p> : null}
      {!loading && error ? <p className="banner banner-error">{error}</p> : null}
      {!loading && !error && readings.length === 0 ? <p className="empty">No readings yet.</p> : null}

      {readings.length > 0 ? (
        <div
          className="reading-list"
          ref={listRef}
          onScroll={handleScroll}
          aria-label={`${node.name} readings`}
        >
          {readings.map((reading) => (
            <article className="reading" key={reading.id}>
              <p className="reading-time">{formatReceivedAt(reading.receivedAt)}</p>
              <p>Temperature: {formatNumber(reading.temperature)} °C</p>
              <p>Humidity: {formatNumber(reading.humidity)} %RH</p>
              <p>Pressure: {formatNumber(reading.pressure)} hPa</p>
              <p>Battery: {formatBatteryVolts(reading.batteryMv)} V</p>
            </article>
          ))}
        </div>
      ) : null}

      {nextCursor ? (
        <button type="button" onClick={loadOlder} disabled={loadingOlder}>
          Load older readings
        </button>
      ) : null}
      {olderError ? <p className="banner banner-error">{olderError}</p> : null}
    </section>
  );
}
