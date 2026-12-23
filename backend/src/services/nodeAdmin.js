import { isNodeProfile, isRemoteNodeId } from '../mqtt/profiles.js';

const NODE_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const DEVICE_TYPE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 ._+-]{0,63}$/;
const NAME_MAX = 80;
export const DEFAULT_REMOTE_DEVICE_TYPE = 'nRF52840';

function invalid(error) {
  return { ok: false, error };
}

export function parseDisplayName(value) {
  if (typeof value !== 'string') return invalid('Enter a display name.');
  const name = value.trim();
  if (!name) return invalid('Enter a display name.');
  if (name.length > NAME_MAX) return invalid('Use a display name of at most 80 characters.');
  if (/[\u0000-\u001F]/.test(name)) {
    return invalid('The display name contains unsupported characters.');
  }
  return { ok: true, name };
}

export function parseNodeRegistration(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return invalid('Registration body must be a JSON object.');
  }

  const nodeId = typeof body.nodeId === 'string' ? body.nodeId.trim() : '';
  if (!NODE_ID_PATTERN.test(nodeId)) return invalid('Invalid node identifier.');
  if (!isRemoteNodeId(nodeId)) {
    return invalid('Remote node identifiers must be sensor-01 through sensor-99.');
  }

  const providedType = typeof body.deviceType === 'string' ? body.deviceType.trim() : '';
  const deviceType = providedType || DEFAULT_REMOTE_DEVICE_TYPE;
  if (!DEVICE_TYPE_PATTERN.test(deviceType)) return invalid('Invalid device type.');

  const profile = typeof body.profile === 'string' ? body.profile.trim() : '';
  if (!isNodeProfile(profile)) return invalid('Select a weather or air_quality profile.');

  const name = parseDisplayName(body.name);
  if (!name.ok) return name;

  return {
    ok: true,
    nodeId,
    deviceType,
    deviceTypeProvided: Boolean(providedType),
    profile,
    name: name.name,
  };
}

export function parseNodeUpdate(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return invalid('Update body must be a JSON object.');
  }

  const hasName = Object.prototype.hasOwnProperty.call(body, 'name');
  const hasEnabled = Object.prototype.hasOwnProperty.call(body, 'enabled');
  if (!hasName && !hasEnabled) {
    return invalid('Provide a display name or an enabled flag.');
  }

  const update = { ok: true };
  if (hasName) {
    const name = parseDisplayName(body.name);
    if (!name.ok) return name;
    update.name = name.name;
  }
  if (hasEnabled) {
    if (typeof body.enabled !== 'boolean') {
      return invalid('enabled must be true or false.');
    }
    update.enabled = body.enabled;
  }
  return update;
}
