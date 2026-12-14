import { Link } from 'react-router-dom';
import { Battery, Calendar, Droplets, Gauge, Info, Radio, Thermometer } from 'lucide-react';
import MeasurementTile from './MeasurementTile.jsx';
import NodeStatusBadge from './NodeStatusBadge.jsx';
import { formatBatteryVolts, formatNumber, formatReceivedAt, nodePresence } from '../services/format.js';

export default function NodeCard({ node, reading, now }) {
  const status = reading ?? {
    measurement: null,
    loading: true,
    error: null,
    refreshError: null,
    stale: false,
  };
  const measurement = status.measurement;
  const presence = nodePresence({
    enabled: node.enabled !== false,
    lastSeen: measurement?.receivedAt ?? node.lastSeen,
    appliedIntervalSec: node.appliedIntervalSec,
    now,
  });
  const tiles = [
    {
      icon: Thermometer,
      label: 'Temperature',
      value: measurement ? `${formatNumber(measurement.temperature)} °C` : 'No data',
    },
    {
      icon: Droplets,
      label: 'Humidity',
      value: measurement ? `${formatNumber(measurement.humidity)} %RH` : 'No data',
    },
    {
      icon: Gauge,
      label: 'Pressure',
      value: measurement ? `${formatNumber(measurement.pressure)} hPa` : 'No data',
    },
    {
      icon: Battery,
      label: 'Battery',
      value: measurement ? `${formatBatteryVolts(measurement.batteryMv)} V` : 'No data',
    },
  ];

  return (
    <section className="surface-card node-card" aria-labelledby={`node-${node.id}`}>
      <div className="node-card-top">
        <div className="node-identity">
          <span className="node-icon" aria-hidden="true"><Radio size={16} /></span>
          <div>
            <h2 id={`node-${node.id}`}>{node.name}</h2>
            <p className="node-meta">
              <span>{node.deviceType}</span>
              <span aria-hidden="true">·</span>
              <span>Status:</span>
              <NodeStatusBadge presence={presence} />
              {status.stale ? <span className="stale-label">Stale</span> : null}
            </p>
          </div>
        </div>
        <Link className="icon-button" to={`/nodes/${encodeURIComponent(node.id)}`} aria-label={`Open ${node.name}`}>
          <Info size={16} />
        </Link>
      </div>

      {status.loading ? <p>Loading measurements…</p> : null}
      {status.error ? <p className="banner banner-error">{status.error}</p> : null}
      {!status.loading && !status.error ? (
        <>
          <p className="latest-reading">
            <Calendar size={15} aria-hidden="true" />
            Latest reading: {measurement ? formatReceivedAt(measurement.receivedAt) : 'No data'}
          </p>
          {status.stale ? (
            <p className="banner" role="status">
              The latest refresh failed. These readings may be out of date.
              {status.refreshError ? ` ${status.refreshError}` : ''}
            </p>
          ) : null}
          <div className="measure-grid">
            {tiles.map((tile) => (
              <MeasurementTile key={tile.label} icon={tile.icon} label={tile.label} value={tile.value} />
            ))}
          </div>
        </>
      ) : null}
    </section>
  );
}
