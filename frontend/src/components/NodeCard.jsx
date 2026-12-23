import { Link } from 'react-router-dom';
import { Battery, Calendar, Droplets, Gauge, Info, Radio, Thermometer, Waves, Wind } from 'lucide-react';
import MeasurementTile from './MeasurementTile.jsx';
import NodeStatusBadge from './NodeStatusBadge.jsx';
import { formatReceivedAt, nodePresence } from '../services/format.js';
import { measurementTiles, nodeProfile, profileLabel } from '../services/measurements.js';

const TILE_ICONS = {
  temperature: Thermometer,
  humidity: Droplets,
  pressure: Gauge,
  co2: Wind,
  vocIndex: Waves,
  battery: Battery,
};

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
    appliedSamplingMode: node.appliedSamplingMode,
    now,
  });
  const profile = nodeProfile(node);
  const tiles = measurementTiles(profile, measurement).map((tile) => ({
    ...tile,
    icon: TILE_ICONS[tile.id],
  }));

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
              <span>{profileLabel(profile)}</span>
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
          <div className={profile === 'air_quality' ? 'measure-grid measure-grid-air' : 'measure-grid measure-grid-weather'}>
            {tiles.map((tile) => (
              <MeasurementTile
                key={tile.id}
                icon={tile.icon}
                label={tile.label}
                value={tile.value}
                title={tile.title}
              />
            ))}
          </div>
        </>
      ) : null}
    </section>
  );
}
