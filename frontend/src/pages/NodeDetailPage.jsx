import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Battery, Calendar, Droplets, Gauge, Pencil, Thermometer } from 'lucide-react';
import MeasurementTile from '../components/MeasurementTile.jsx';
import NodeStatusBadge from '../components/NodeStatusBadge.jsx';
import RenameNodeDialog from '../components/RenameNodeDialog.jsx';
import SamplingConfig from '../components/SamplingConfig.jsx';
import EnvironmentalChart from '../components/EnvironmentalChart.jsx';
import { useNodeConfig } from '../hooks/useNodeConfig.js';
import { useStationDashboard } from '../hooks/useDashboardData.js';
import { refreshRegisteredNodes, useNodes } from '../hooks/useNodes.js';
import { updateNode } from '../services/api.js';
import { formatBatteryVolts, formatNumber, formatReceivedAt, nodePresence } from '../services/format.js';
import { nodeLineColor, orderNodesForDashboard } from '../services/nodeLayout.js';

export default function NodeDetailPage() {
  const { nodeId } = useParams();
  const { nodes, loading, error } = useNodes();
  const node = nodes.find((entry) => entry.id === nodeId) ?? null;
  const { readings, now } = useStationDashboard(node ? [node] : []);
  const nodeConfig = useNodeConfig(node?.id);
  const [renaming, setRenaming] = useState(false);
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    document.title = node ? `${node.name} · WeaInfo` : 'Node · WeaInfo';
  }, [node]);

  const reading = node ? readings[node.id] : null;
  const measurement = reading?.measurement ?? null;
  const presence = node
    ? nodePresence({
      enabled: node.enabled !== false,
      lastSeen: measurement?.receivedAt ?? node.lastSeen,
      appliedIntervalSec: node.appliedIntervalSec,
      now,
    })
    : 'nodata';

  async function setEnabled(enabled) {
    setBusy(true);
    setActionError('');
    try {
      await updateNode(node.id, { enabled });
      refreshRegisteredNodes();
    } catch (err) {
      setActionError(err.message);
    } finally {
      setBusy(false);
    }
  }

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
    <>
      <p><Link to="/nodes">Nodes</Link></p>
      {loading ? <p>Loading node…</p> : null}
      {error ? <p className="banner banner-error">{error}</p> : null}
      {!loading && !error && !node ? (
        <>
          <header className="page-heading">
            <h1>Node not found</h1>
            <p>No registered node uses the identifier {nodeId}.</p>
          </header>
        </>
      ) : null}

      {node ? (
        <>
          <header className="page-heading">
            <h1 className="name-edit">
              {node.name}
              <button
                type="button"
                className="icon-button"
                aria-label={`Rename ${node.name}`}
                onClick={() => setRenaming(true)}
              >
                <Pencil size={18} />
              </button>
            </h1>
            <p>{node.id} · {node.deviceType}</p>
          </header>

          <section className="surface-card node-card">
            <p className="node-meta">
              <span>Status:</span>
              <NodeStatusBadge presence={presence} />
            </p>
            {node.enabled === false ? (
              <p className="banner" role="status">
                This node is disabled. New measurements are not stored. Earlier readings remain available.
              </p>
            ) : null}
            {actionError ? <p className="banner banner-error">{actionError}</p> : null}
            <p className="latest-reading">
              <Calendar size={15} aria-hidden="true" />
              Last measurement: {measurement ? formatReceivedAt(measurement.receivedAt) : 'No measurements yet'}
            </p>
            {reading?.error ? <p className="banner banner-error">{reading.error}</p> : null}
            <div className="measure-grid">
              {tiles.map((tile) => (
                <MeasurementTile key={tile.label} icon={tile.icon} label={tile.label} value={tile.value} />
              ))}
            </div>
            <div className="node-actions">
              {node.enabled === false ? (
                <button type="button" disabled={busy} onClick={() => setEnabled(true)}>Enable</button>
              ) : (
                <button type="button" disabled={busy} onClick={() => setEnabled(false)}>Disable</button>
              )}
            </div>
          </section>

          <SamplingConfig
            nodeId={node.id}
            disabled={node.enabled === false}
            config={nodeConfig.config}
            loading={nodeConfig.loading}
            error={nodeConfig.error}
            onChange={nodeConfig.replaceConfig}
          />

          <EnvironmentalChart
            nodes={[{
              ...node,
              color: nodeLineColor(Math.max(0, orderNodesForDashboard(nodes).findIndex((entry) => entry.id === node.id))),
            }]}
            singleNode
          />
        </>
      ) : null}

      {renaming && node ? (
        <RenameNodeDialog node={node} onClose={() => setRenaming(false)} />
      ) : null}
    </>
  );
}
