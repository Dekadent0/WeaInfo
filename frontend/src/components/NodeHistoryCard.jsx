import { useLayoutEffect, useRef, useState } from 'react';
import { Info, Radio } from 'lucide-react';
import { useMeasurementHistory } from '../hooks/useMeasurementHistory.js';
import NodeStatusBadge from './NodeStatusBadge.jsx';
import { formatBatteryVolts, formatNumber, formatReceivedAt, isNodeOnline } from '../services/format.js';

export default function NodeHistoryCard({ node, from = null, to = null, now }) {
  const {
    readings,
    nextCursor,
    loading,
    loadingOlder,
    error,
    refreshError,
    olderError,
    loadOlder,
  } = useMeasurementHistory(node.id, { from, to });
  const listRef = useRef(null);
  const metricsRef = useRef(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const online = isNodeOnline(node.lastSeen, now);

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

  const countLabel = `${readings.length} ${readings.length === 1 ? 'reading' : 'readings'}`;

  return (
    <section className="surface-card history-card" aria-labelledby={`history-${node.id}`}>
      <div className="node-card-top">
        <div className="node-identity">
          <span className="node-icon" aria-hidden="true"><Radio size={16} /></span>
          <div>
            <h2 id={`history-${node.id}`}>{node.name}</h2>
            <p className="node-meta">
              <span>{node.deviceType}</span>
              <span aria-hidden="true">·</span>
              <span>Status:</span>
              <NodeStatusBadge online={online} />
            </p>
          </div>
        </div>
        <div className="details-menu">
          <button
            type="button"
            className="icon-button"
            aria-label={`${node.name} details`}
            aria-expanded={detailsOpen}
            onClick={() => setDetailsOpen((open) => !open)}
          >
            <Info size={16} />
          </button>
          {detailsOpen ? (
            <p className="header-popover" role="status">Additional node details are not available.</p>
          ) : null}
        </div>
      </div>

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
          className="table-scroll"
          ref={listRef}
          onScroll={handleScroll}
        >
          <table>
            <caption className="sr-only">{node.name} measurements, newest first</caption>
            <thead>
              <tr>
                <th scope="col" aria-sort="descending">Timestamp</th>
                <th scope="col">Temperature</th>
                <th scope="col">Humidity</th>
                <th scope="col">Pressure</th>
                <th scope="col">Battery</th>
              </tr>
            </thead>
            <tbody>
              {readings.map((reading) => (
                <tr key={reading.id}>
                  <td>{formatReceivedAt(reading.receivedAt)}</td>
                  <td>{formatNumber(reading.temperature)} °C</td>
                  <td>{formatNumber(reading.humidity)} %RH</td>
                  <td>{formatNumber(reading.pressure)} hPa</td>
                  <td>{formatBatteryVolts(reading.batteryMv)} V</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {!loading && !error && readings.length > 0 ? (
        <div className="history-card-footer">
          <p>{`Showing ${countLabel}`}</p>
          {nextCursor ? (
            <button type="button" onClick={loadOlder} disabled={loadingOlder}>
              {loadingOlder ? 'Loading…' : 'Load older readings'}
            </button>
          ) : null}
        </div>
      ) : null}
      {olderError ? <p className="banner banner-error">{olderError}</p> : null}
    </section>
  );
}
