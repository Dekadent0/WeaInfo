import MeasurementCards from './MeasurementCards.jsx';
import { formatReceivedAt, isNodeOnline } from '../services/format.js';

export default function NodeSection({ node, reading, now }) {
  const status = reading ?? {
    measurement: null,
    loading: true,
    error: null,
    refreshError: null,
    stale: false,
  };
  const online = isNodeOnline(status.measurement?.receivedAt, now);

  return (
    <section className="node-section" aria-labelledby={`node-${node.id}`}>
      <h2 id={`node-${node.id}`}>{node.name}</h2>
      <p className="device-type">{node.deviceType}</p>
      {status.loading ? <p>Loading measurements…</p> : null}
      {status.error ? <p className="banner banner-error">{status.error}</p> : null}
      {!status.loading && !status.error ? (
        <>
          <p>
            Status:{' '}
            <span className={online ? 'status-online' : 'status-offline'}>
              {online ? 'Online' : 'Offline'}
            </span>
            {status.stale ? <span className="stale-label">Stale</span> : null}
          </p>
          <p>
            Latest reading:{' '}
            {status.measurement ? formatReceivedAt(status.measurement.receivedAt) : 'No data'}
          </p>
          {status.stale ? (
            <p className="banner" role="status">
              The latest refresh failed. These readings may be out of date.
              {status.refreshError ? ` ${status.refreshError}` : ''}
            </p>
          ) : null}
          <MeasurementCards measurement={status.measurement} />
        </>
      ) : null}
    </section>
  );
}
