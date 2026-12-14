import { useState } from 'react';
import Dialog from './Dialog.jsx';
import { refreshRegisteredNodes } from '../hooks/useNodes.js';
import { updateNode } from '../services/api.js';
import { validateDisplayName } from '../services/nodeQr.js';

export default function RenameNodeDialog({ node, onClose }) {
  const [name, setName] = useState(node.name);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    const parsed = validateDisplayName(name);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    setBusy(true);
    setError('');
    try {
      await updateNode(node.id, { name: parsed.name });
      refreshRegisteredNodes();
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <Dialog title="Rename node" onClose={onClose}>
      <p className="filter-note">
        The display name is stored with the node record. The identifier {node.id} stays the same.
      </p>
      {error ? <p className="banner banner-error">{error}</p> : null}
      <form className="dialog-form" onSubmit={submit}>
        <label className="form-field">
          Display name
          <input
            value={name}
            maxLength={80}
            autoFocus
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <div className="dialog-actions">
          <button type="submit" className="button-primary" disabled={busy}>Save</button>
          <button type="button" onClick={onClose} disabled={busy}>Cancel</button>
        </div>
      </form>
    </Dialog>
  );
}
