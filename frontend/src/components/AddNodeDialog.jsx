import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import Dialog from './Dialog.jsx';
import { createNode } from '../services/api.js';
import { refreshRegisteredNodes } from '../hooks/useNodes.js';
import { parseNodeQr, validateDisplayName, validateManualNode, validateProfile } from '../services/nodeQr.js';

function cameraMessage(error) {
  const name = error?.name || '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'Camera permission was denied. Enter the node details manually.';
  }
  if (name === 'NotFoundError' || name === 'NotReadableError') {
    return 'No usable camera was found. Enter the node details manually.';
  }
  return 'The camera could not be started. Enter the node details manually.';
}

function QrScanner({ onResult, onError }) {
  const onResultRef = useRef(onResult);
  const onErrorRef = useRef(onError);
  onResultRef.current = onResult;
  onErrorRef.current = onError;

  useEffect(() => {
    const scanner = new Html5Qrcode('node-qr-reader');
    let cancelled = false;

    scanner.start(
      { facingMode: 'environment' },
      { fps: 8, qrbox: { width: 220, height: 220 } },
      (decoded) => {
        const parsed = parseNodeQr(decoded);
        if (parsed.ok) onResultRef.current(parsed);
        else onErrorRef.current(parsed.error);
      },
      () => {},
    ).catch((error) => {
      if (!cancelled) onErrorRef.current(cameraMessage(error), { fatal: true });
    });

    return () => {
      cancelled = true;
      const stop = scanner.isScanning ? scanner.stop() : Promise.resolve();
      stop.catch(() => {}).finally(() => {
        try {
          scanner.clear();
        } catch {
          // The scanner element is already gone.
        }
      });
    };
  }, []);

  return <div id="node-qr-reader" />;
}

export default function AddNodeDialog({ onClose }) {
  const secure = window.isSecureContext;
  const [scanning, setScanning] = useState(false);
  const [detected, setDetected] = useState(null);
  const [nodeId, setNodeId] = useState('');
  const [deviceType, setDeviceType] = useState('');
  const [profile, setProfile] = useState('weather');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function register(payload) {
    setBusy(true);
    setError('');
    try {
      await createNode(payload);
      refreshRegisteredNodes();
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  function submitDetected(event) {
    event.preventDefault();
    const display = validateDisplayName(name);
    if (!display.ok) {
      setError(display.error);
      return;
    }
    const selected = validateProfile(profile);
    if (!selected.ok) {
      setError(selected.error);
      return;
    }
    register({
      nodeId: detected.nodeId,
      deviceType: detected.deviceType,
      profile: selected.profile,
      name: display.name,
    });
  }

  function submitManual(event) {
    event.preventDefault();
    const parsed = validateManualNode({ nodeId, deviceType, name, profile });
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    register(parsed);
  }

  return (
    <Dialog title="Add node" onClose={onClose}>
      <p className="filter-note">
        Scan the node QR code or enter the identifier printed with the device.
        The code identifies the node and does not authenticate it.
      </p>
      {error ? <p className="banner banner-error">{error}</p> : null}

      {detected ? (
        <form className="dialog-form" onSubmit={submitDetected}>
          <p>Node identifier: <strong>{detected.nodeId}</strong></p>
          <p>Device type: <strong>{detected.deviceType}</strong></p>
          <label className="form-field">
            Profile
            <select value={profile} onChange={(event) => setProfile(event.target.value)}>
              <option value="weather">Weather</option>
              <option value="air_quality">Air quality</option>
            </select>
          </label>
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
            <button type="submit" className="button-primary" disabled={busy}>Register</button>
            <button type="button" onClick={() => setDetected(null)} disabled={busy}>Scan again</button>
          </div>
        </form>
      ) : (
        <>
          {secure ? (
            scanning ? (
              <>
                <QrScanner
                  onResult={(parsed) => {
                    setScanning(false);
                    setDetected(parsed);
                    setError('');
                  }}
                  onError={(message, options) => {
                    setError(message);
                    if (options?.fatal) setScanning(false);
                  }}
                />
                <button type="button" onClick={() => setScanning(false)}>Stop camera</button>
              </>
            ) : (
              <button type="button" onClick={() => { setError(''); setScanning(true); }}>
                Scan QR code
              </button>
            )
          ) : (
            <p className="banner" role="status">
              Camera scanning needs a secure page, such as localhost or HTTPS.
              Enter the node details below.
            </p>
          )}

          <form className="dialog-form" onSubmit={submitManual}>
            <label className="form-field">
              Node identifier
              <input value={nodeId} onChange={(event) => setNodeId(event.target.value)} />
            </label>
            <label className="form-field">
              Device type
              <input value={deviceType} onChange={(event) => setDeviceType(event.target.value)} />
            </label>
            <label className="form-field">
              Profile
              <select value={profile} onChange={(event) => setProfile(event.target.value)}>
                <option value="weather">Weather</option>
                <option value="air_quality">Air quality</option>
              </select>
            </label>
            <label className="form-field">
              Display name
              <input value={name} maxLength={80} onChange={(event) => setName(event.target.value)} />
            </label>
            <div className="dialog-actions">
              <button type="submit" className="button-primary" disabled={busy}>Register</button>
              <button type="button" onClick={onClose} disabled={busy}>Cancel</button>
            </div>
          </form>
        </>
      )}
    </Dialog>
  );
}
