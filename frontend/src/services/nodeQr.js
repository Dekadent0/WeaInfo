const NODE_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const REMOTE_NODE_ID_PATTERN = /^sensor-(0[1-9]|[1-9][0-9])$/;
const DEVICE_TYPE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 ._+-]{0,63}$/;
const NODE_PROFILES = new Set(['weather', 'air_quality']);

export function validateDisplayName(value) {
  const name = typeof value === 'string' ? value.trim() : '';
  if (!name) return { ok: false, error: 'Enter a display name.' };
  if (name.length > 80) return { ok: false, error: 'Use a display name of at most 80 characters.' };
  if (/[\u0000-\u001F]/.test(name)) {
    return { ok: false, error: 'The display name contains unsupported characters.' };
  }
  return { ok: true, name };
}

export function parseNodeQr(text) {
  let data;
  try {
    data = JSON.parse(String(text ?? ''));
  } catch {
    return { ok: false, error: 'This QR code is not valid JSON.' };
  }
  if (!data || typeof data !== 'object' || Array.isArray(data) || data.type !== 'weainfo-node') {
    return { ok: false, error: 'This QR code is not a WeaInfo node.' };
  }

  const nodeId = typeof data.nodeId === 'string' ? data.nodeId.trim() : '';
  if (!NODE_ID_PATTERN.test(nodeId) || !REMOTE_NODE_ID_PATTERN.test(nodeId)) {
    return { ok: false, error: 'The QR code has an invalid node identifier.' };
  }

  const deviceType = typeof data.deviceType === 'string' ? data.deviceType.trim() : '';
  if (!DEVICE_TYPE_PATTERN.test(deviceType)) {
    return { ok: false, error: 'The QR code has an invalid device type.' };
  }

  return { ok: true, nodeId, deviceType };
}

export function validateProfile(value) {
  const profile = typeof value === 'string' ? value.trim() : '';
  if (!NODE_PROFILES.has(profile)) {
    return { ok: false, error: 'Select a weather or air quality profile.' };
  }
  return { ok: true, profile };
}

export function validateManualNode({ nodeId, deviceType, name, profile }) {
  const id = typeof nodeId === 'string' ? nodeId.trim() : '';
  if (!REMOTE_NODE_ID_PATTERN.test(id)) {
    return { ok: false, error: 'Enter a node identifier from sensor-01 through sensor-99.' };
  }
  const type = typeof deviceType === 'string' ? deviceType.trim() : '';
  if (!DEVICE_TYPE_PATTERN.test(type)) return { ok: false, error: 'Enter a valid device type.' };
  const selected = validateProfile(profile);
  if (!selected.ok) return selected;
  const display = validateDisplayName(name);
  if (!display.ok) return display;
  return {
    ok: true,
    nodeId: id,
    deviceType: type,
    profile: selected.profile,
    name: display.name,
  };
}
