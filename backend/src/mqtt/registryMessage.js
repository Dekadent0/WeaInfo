import {
  isNodeProfile,
  isRemoteNodeId,
  MAX_REMOTE_NODES,
  REGISTRY_STATE_TOPIC,
} from './profiles.js';

function reject(reason) {
  return { ok: false, reason };
}

function decodePayload(payload) {
  if (Buffer.isBuffer(payload) || typeof payload === 'string') {
    try {
      return { ok: true, value: JSON.parse(payload.toString()) };
    } catch {
      return reject('Invalid JSON');
    }
  }
  if (payload && typeof payload === 'object') {
    return { ok: true, value: payload };
  }
  return reject('Invalid JSON');
}

export function normalizeRegistryNodes(nodes) {
  if (!Array.isArray(nodes)) return reject('Registry nodes must be an array');
  if (nodes.length > MAX_REMOTE_NODES) {
    return reject(`The gateway accepts at most ${MAX_REMOTE_NODES} remote nodes`);
  }

  const seen = new Set();
  const normalized = [];
  for (const entry of nodes) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      return reject('Each registry node must be a JSON object');
    }
    const nodeId = typeof entry.nodeId === 'string' ? entry.nodeId.trim() : '';
    if (!isRemoteNodeId(nodeId)) {
      return reject(`Invalid remote node identifier "${String(entry.nodeId)}"`);
    }
    if (!isNodeProfile(entry.profile)) {
      return reject(`Invalid profile for "${nodeId}"`);
    }
    if (seen.has(nodeId)) {
      return reject(`Duplicate node identifier "${nodeId}"`);
    }
    seen.add(nodeId);
    normalized.push({ nodeId, profile: entry.profile });
  }

  normalized.sort((left, right) => (left.nodeId < right.nodeId ? -1 : left.nodeId > right.nodeId ? 1 : 0));
  return { ok: true, value: normalized };
}

export function registrySnapshotsEqual(left, right) {
  if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false;
  return left.every((entry, index) => (
    entry.nodeId === right[index].nodeId && entry.profile === right[index].profile
  ));
}

export function validateRegistryState({ topic, payload }) {
  if (topic !== REGISTRY_STATE_TOPIC) {
    return reject(`Unrecognized registry topic: ${String(topic)}`);
  }
  const decoded = decodePayload(payload);
  if (!decoded.ok) return decoded;
  const data = decoded.value;
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return reject('Registry payload must be a JSON object');
  }
  const nodes = normalizeRegistryNodes(data.nodes);
  if (!nodes.ok) return nodes;
  return { ok: true, value: { nodes: nodes.value } };
}

export function buildRegistrySnapshot(nodes) {
  return { nodes: normalizeRegistryNodes(nodes).value ?? [] };
}
