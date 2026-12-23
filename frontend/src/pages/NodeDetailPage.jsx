import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Battery, Calendar, Cpu, Droplets, Gauge, Pencil, Thermometer, Waves, Wind } from 'lucide-react';
import MeasurementTile from '../components/MeasurementTile.jsx';
import NodeStatusBadge from '../components/NodeStatusBadge.jsx';
import RenameNodeDialog from '../components/RenameNodeDialog.jsx';
import SamplingConfig from '../components/SamplingConfig.jsx';
import EnvironmentalChart from '../components/EnvironmentalChart.jsx';
import Dialog from '../components/Dialog.jsx';
import { useNodeConfig } from '../hooks/useNodeConfig.js';
import { useStationDashboard } from '../hooks/useDashboardData.js';
import { refreshRegisteredNodes, useNodes } from '../hooks/useNodes.js';
import { deleteNode, updateNode } from '../services/api.js';
import { formatReceivedAt, nodePresence } from '../services/format.js';
import { measurementTiles, nodeProfile, profileLabel } from '../services/measurements.js';
import { nodeLineColor, orderNodesForDashboard } from '../services/nodeLayout.js';

export default function NodeDetailPage() {
  const { nodeId } = useParams();
  const navigate = useNavigate();
  const { nodes, loading, error } = useNodes();
  const node = nodes.find((entry) => entry.id === nodeId) ?? null;
  const { readings, now } = useStationDashboard(node ? [node] : []);
  const nodeConfig = useNodeConfig(node?.id);
  const [renaming, setRenaming] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [confirmDisable, setConfirmDisable] = useState(false);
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
      appliedSamplingMode: node.appliedSamplingMode,
      now,
    })
    : 'nodata';

  async function setEnabled(enabled) {
    setBusy(true);
    setActionError('');
    try {
      await updateNode(node.id, { enabled });
      refreshRegisteredNodes();
      setConfirmDisable(false);
    } catch (err) {
      setActionError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function removeCurrentNode() {
    setBusy(true);
    setActionError('');
    try {
      await deleteNode(node.id);
      refreshRegisteredNodes();
      navigate('/nodes');
    } catch (err) {
      setActionError(err.message);
      setConfirmRemove(false);
    } finally {
      setBusy(false);
    }
  }

  const profile = node ? nodeProfile(node) : 'weather';
  const tileIcons = {
    temperature: Thermometer,
    humidity: Droplets,
    pressure: Gauge,
    co2: Wind,
    vocIndex: Waves,
    battery: Battery,
  };
  const tiles = measurementTiles(profile, measurement).map((tile) => ({
    ...tile,
    icon: tileIcons[tile.id],
  }));

  return (
    <>
      <p className="page-back-wrap">
        <Link className="page-back" to="/nodes">
          <ArrowLeft size={16} aria-hidden="true" />
          <Cpu size={16} aria-hidden="true" />
          Nodes
        </Link>
      </p>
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
            <p>{node.id} · {profileLabel(profile)}</p>
          </header>

          <div className="node-detail-top">
            <section className="surface-card node-card">
              <h2>Sensor readings</h2>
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
              <div className={profile === 'air_quality' ? 'measure-grid measure-grid-air' : 'measure-grid measure-grid-weather'}>
                {tiles.map((tile) => (
                  <MeasurementTile
                    key={tile.id}
                    icon={tile.icon}
                    label={tile.label}
                    value={tile.value}
                    title={tile.title}
                    level={tile.level}
                  />
                ))}
              </div>
              <div className="node-actions">
                {node.enabled === false ? (
                  <button type="button" disabled={busy} onClick={() => setEnabled(true)}>Enable</button>
                ) : (
                  <button type="button" disabled={busy} onClick={() => setConfirmDisable(true)}>Disable</button>
                )}
                {node.id === 'central-01' ? null : (
                  <button
                    type="button"
                    className="button-danger"
                    disabled={busy}
                    onClick={() => setConfirmRemove(true)}
                  >
                    Remove node
                  </button>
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
          </div>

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

      {confirmDisable && node ? (
        <Dialog title={`Disable ${node.name}`} onClose={() => { if (!busy) setConfirmDisable(false); }}>
          <p>
            New measurements from {node.id} will be rejected. Readings already stored stay available.
          </p>
          <div className="dialog-actions">
            <button type="button" className="button-primary" disabled={busy} onClick={() => setEnabled(false)}>
              Disable
            </button>
            <button type="button" disabled={busy} onClick={() => setConfirmDisable(false)}>Cancel</button>
          </div>
        </Dialog>
      ) : null}

      {confirmRemove && node ? (
        <Dialog title={`Remove ${node.name}`} onClose={() => { if (!busy) setConfirmRemove(false); }}>
          <p>
            {node.id} will be removed from the active node list. Historical measurements stay stored
            and can be restored if the same identifier is registered again.
          </p>
          <div className="dialog-actions">
            <button type="button" className="button-danger" disabled={busy} onClick={removeCurrentNode}>
              Remove node
            </button>
            <button type="button" disabled={busy} onClick={() => setConfirmRemove(false)}>Cancel</button>
          </div>
        </Dialog>
      ) : null}
    </>
  );
}
