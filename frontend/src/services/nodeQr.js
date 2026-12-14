const NODE_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const DEVICE_TYPE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 ._+-]{0,63}$/;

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
  if (!NODE_ID_PATTERN.test(nodeId)) {
    return { ok: false, error: 'The QR code has an invalid node identifier.' };
  }

  const deviceType = typeof data.deviceType === 'string' ? data.deviceType.trim() : '';
  if (!DEVICE_TYPE_PATTERN.test(deviceType)) {
    return { ok: false, error: 'The QR code has an invalid device type.' };
  }

  return { ok: true, nodeId, deviceType };
}

export function validateManualNode({ nodeId, deviceType, name }) {
  const id = typeof nodeId === 'string' ? nodeId.trim() : '';
  if (!NODE_ID_PATTERN.test(id)) return { ok: false, error: 'Enter a valid node identifier.' };
  const type = typeof deviceType === 'string' ? deviceType.trim() : '';
  if (!DEVICE_TYPE_PATTERN.test(type)) return { ok: false, error: 'Enter a valid device type.' };
  const display = validateDisplayName(name);
  if (!display.ok) return display;
  return { ok: true, nodeId: id, deviceType: type, name: display.name };
}
