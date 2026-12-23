import { isConfigurableNode, normalizeSamplingMode } from './samplingCapabilities.js';

export { isConfigurableNode };
export const MIN_INTERVAL_SEC = 5;
export const MAX_INTERVAL_SEC = 3600;
export const MAX_REVISION = 2147483647;
export const CONFIG_STATE_TOPIC = 'weather/nodes/+/config/state';
export const CONFIG_SET_TOPIC = 'weather/nodes/+/config/set';

const NODE_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

function reject(reason) {
  return { ok: false, reason };
}

function nodeIdFromConfigTopic(topic, leaf) {
  if (typeof topic !== 'string') return null;
  const parts = topic.split('/');
  if (parts.length !== 5) return null;
  if (parts[0] !== 'weather' || parts[1] !== 'nodes' || parts[3] !== 'config' || parts[4] !== leaf) {
    return null;
  }
  if (!NODE_ID_PATTERN.test(parts[2])) return null;
  return parts[2];
}

function decodePayload(payload) {
  if (Buffer.isBuffer(payload) || typeof payload === 'string') {
    try {
      return { ok: true, value: JSON.parse(payload.toString()) };
    } catch {
      return reject('Invalid JSON');
    }
  }
  if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
    return { ok: true, value: payload };
  }
  return reject('Invalid JSON');
}

function readInterval(data) {
  const value = data.samplingIntervalSec;
  if (!Number.isInteger(value) || value < MIN_INTERVAL_SEC || value > MAX_INTERVAL_SEC) {
    return reject('Sampling interval must be an integer from 5 to 3600 seconds');
  }
  return { ok: true, value };
}

function readRevision(data, { minimum }) {
  const value = data.revision;
  if (!Number.isInteger(value) || value < minimum || value > MAX_REVISION) {
    return reject(`Revision must be an integer from ${minimum} to ${MAX_REVISION}`);
  }
  return { ok: true, value };
}

function readConfigObject(payload) {
  const decoded = decodePayload(payload);
  if (!decoded.ok) return decoded;
  const data = decoded.value;
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return reject('Configuration payload must be a JSON object');
  }
  return { ok: true, value: data };
}

export function configCommandTopic(nodeId) {
  return `weather/nodes/${nodeId}/config/set`;
}

export function validateConfigState({ topic, payload }) {
  const nodeId = nodeIdFromConfigTopic(topic, 'state');
  if (!nodeId) return reject(`Unrecognized configuration topic: ${String(topic)}`);
  const decoded = readConfigObject(payload);
  if (!decoded.ok) return decoded;
  const interval = readInterval(decoded.value);
  if (!interval.ok) return interval;
  const revision = readRevision(decoded.value, { minimum: 0 });
  if (!revision.ok) return revision;
  const mode = normalizeSamplingMode(decoded.value.samplingMode);
  if (!mode.ok) return reject(mode.reason);
  if (revision.value === 0 && (interval.value !== 60 || mode.value !== 'fixed')) {
    return reject('Revision 0 is valid only for a 60 second fixed interval');
  }
  if (decoded.value.status !== 'applied') {
    return reject('Configuration status must be applied');
  }
  return {
    ok: true,
    value: {
      nodeId,
      intervalSec: interval.value,
      samplingMode: mode.value,
      revision: revision.value,
    },
  };
}

export function validateConfigSet({ topic, payload }) {
  const nodeId = nodeIdFromConfigTopic(topic, 'set');
  if (!nodeId) return reject(`Unrecognized configuration topic: ${String(topic)}`);
  const decoded = readConfigObject(payload);
  if (!decoded.ok) return decoded;
  const interval = readInterval(decoded.value);
  if (!interval.ok) return interval;
  const revision = readRevision(decoded.value, { minimum: 1 });
  if (!revision.ok) return revision;
  const mode = normalizeSamplingMode(decoded.value.samplingMode);
  if (!mode.ok) return reject(mode.reason);
  return {
    ok: true,
    value: {
      nodeId,
      intervalSec: interval.value,
      samplingMode: mode.value,
      revision: revision.value,
    },
  };
}
