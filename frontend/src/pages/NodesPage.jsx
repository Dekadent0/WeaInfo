import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Radio } from 'lucide-react';
import AddNodeDialog from '../components/AddNodeDialog.jsx';
import NodeStatusBadge from '../components/NodeStatusBadge.jsx';
import RenameNodeDialog from '../components/RenameNodeDialog.jsx';
import { refreshRegisteredNodes, useNodes } from '../hooks/useNodes.js';
import { updateNode } from '../services/api.js';
import { formatReceivedAt, nodePresence } from '../services/format.js';
import { nodeProfile, profileLabel } from '../services/measurements.js';

export default function NodesPage() {
  const { nodes, loading, error } = useNodes();
  const [adding, setAdding] = useState(false);
  const [renaming, setRenaming] = useState(null);
  const [confirmDisable, setConfirmDisable] = useState(null);
  const [actionError, setActionError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    document.title = 'Nodes · WeaInfo';
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(timer);
  }, []);

  async function setEnabled(node, enabled) {
    setBusyId(node.id);
    setActionError('');
    try {
      await updateNode(node.id, { enabled });
      refreshRegisteredNodes();
      setConfirmDisable(null);
    } catch (err) {
      setActionError(err.message);
    } finally {
      setBusyId('');
    }
  }

  return (
    <>
      <header className="page-heading page-heading-row">
        <div>
          <h1>Nodes</h1>
          <p>Registered monitoring nodes.</p>
        </div>
        <button type="button" className="button-primary" onClick={() => setAdding(true)}>
          <Plus size={16} aria-hidden="true" />
          Add Node
        </button>
      </header>

      {loading ? <p>Loading nodes…</p> : null}
      {error ? <p className="banner banner-error">{error}</p> : null}
      {actionError ? <p className="banner banner-error">{actionError}</p> : null}
      {!loading && !error && nodes.length === 0 ? <p>No sensor nodes are registered.</p> : null}

      <div className="node-grid">
        {nodes.map((node) => {
          const presence = nodePresence({
            enabled: node.enabled !== false,
            lastSeen: node.lastSeen,
            appliedIntervalSec: node.appliedIntervalSec,
            appliedSamplingMode: node.appliedSamplingMode,
            now,
          });
          return (
            <article key={node.id} className="surface-card node-card">
              <div className="node-card-top">
                <div className="node-identity">
                  <span className="node-icon" aria-hidden="true"><Radio size={16} /></span>
                  <div>
                    <h2>
                      <Link to={`/nodes/${encodeURIComponent(node.id)}`}>{node.name}</Link>
                    </h2>
                    <p className="node-meta">
                      <span>{node.id}</span>
                      <span aria-hidden="true">·</span>
                      <span>{node.deviceType}</span>
                      <span aria-hidden="true">·</span>
                      <span>{profileLabel(nodeProfile(node))}</span>
                    </p>
                  </div>
                </div>
                <NodeStatusBadge presence={presence} />
              </div>
              <p className="latest-reading">
                Last measurement: {node.lastSeen ? formatReceivedAt(node.lastSeen) : 'No measurements yet'}
              </p>
              <div className="node-actions">
                <Link className="button-link" to={`/nodes/${encodeURIComponent(node.id)}`}>Open</Link>
                <button type="button" onClick={() => setRenaming(node)}>Rename</button>
                {node.enabled === false ? (
                  <button type="button" disabled={busyId === node.id} onClick={() => setEnabled(node, true)}>
                    Enable
                  </button>
                ) : (
                  <button type="button" disabled={busyId === node.id} onClick={() => setConfirmDisable(node)}>
                    Disable
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {adding ? <AddNodeDialog onClose={() => setAdding(false)} /> : null}
      {renaming ? <RenameNodeDialog node={renaming} onClose={() => setRenaming(null)} /> : null}
      {confirmDisable ? (
        <DisableDialog
          node={confirmDisable}
          busy={busyId === confirmDisable.id}
          onCancel={() => setConfirmDisable(null)}
          onConfirm={() => setEnabled(confirmDisable, false)}
        />
      ) : null}
    </>
  );
}

function DisableDialog({ node, busy, onCancel, onConfirm }) {
  return (
    <div className="dialog-backdrop" onMouseDown={onCancel}>
      <div
        className="dialog surface-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="disable-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <h2 id="disable-title">Disable {node.name}</h2>
        <p>
          New measurements from {node.id} will be rejected. Readings already stored stay available.
        </p>
        <div className="dialog-actions">
          <button type="button" className="button-primary" disabled={busy} onClick={onConfirm}>Disable</button>
          <button type="button" disabled={busy} onClick={onCancel}>Cancel</button>
        </div>
      </div>
    </div>
  );
}
