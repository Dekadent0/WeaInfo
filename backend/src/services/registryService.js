import {
  GATEWAY_NODE_ID,
  REGISTRY_SET_TOPIC,
} from '../mqtt/profiles.js';
import {
  buildRegistrySnapshot,
  normalizeRegistryNodes,
  registrySnapshotsEqual,
  validateRegistryState,
} from '../mqtt/registryMessage.js';
import {
  getRegistryState,
  listEnabledRemoteNodes,
  markRegistryPublish,
  saveAppliedRegistry,
} from '../repositories/registryRepository.js';

function presentRegistry(desiredNodes, state) {
  const appliedNodes = state.appliedNodes;
  let status = 'unknown';
  if (appliedNodes) {
    status = registrySnapshotsEqual(desiredNodes, appliedNodes) ? 'synchronized' : 'pending';
  }
  if (state.publishFailed && status !== 'synchronized') status = 'publish_failed';
  return {
    gatewayId: GATEWAY_NODE_ID,
    desired: buildRegistrySnapshot(desiredNodes),
    applied: appliedNodes ? { nodes: appliedNodes } : null,
    status,
    updatedAt: state.updatedAt ? new Date(state.updatedAt).toISOString() : null,
    confirmedAt: state.confirmedAt ? new Date(state.confirmedAt).toISOString() : null,
  };
}

export async function getDesiredRegistry(pool) {
  const nodes = await listEnabledRemoteNodes(pool);
  const normalized = normalizeRegistryNodes(nodes);
  if (!normalized.ok) {
    throw new Error(normalized.reason);
  }
  return normalized.value;
}

export async function getGatewayRegistry(pool) {
  const desiredNodes = await getDesiredRegistry(pool);
  const state = await getRegistryState(pool);
  return presentRegistry(desiredNodes, state);
}

export async function publishGatewayRegistry(pool, mqtt) {
  const desiredNodes = await getDesiredRegistry(pool);
  const snapshot = buildRegistrySnapshot(desiredNodes);
  const updatedAt = new Date();

  if (!mqtt?.isConnected?.()) {
    await markRegistryPublish(pool, { failed: true, updatedAt });
    return { published: false, snapshot, status: 'publish_failed' };
  }

  try {
    await mqtt.publish(REGISTRY_SET_TOPIC, JSON.stringify(snapshot), { qos: 1, retain: true });
  } catch (err) {
    await markRegistryPublish(pool, { failed: true, updatedAt });
    return { published: false, snapshot, status: 'publish_failed', reason: err.message };
  }

  await markRegistryPublish(pool, { failed: false, updatedAt });
  const view = await getGatewayRegistry(pool);
  return { published: true, snapshot, status: view.status };
}

export async function ingestRegistryState(pool, { topic, payload, receivedAt = new Date() }) {
  const parsed = validateRegistryState({ topic, payload });
  if (!parsed.ok) return parsed;
  await saveAppliedRegistry(pool, { nodes: parsed.value.nodes, confirmedAt: receivedAt });
  const view = await getGatewayRegistry(pool);
  return { ok: true, registry: view };
}

export async function syncGatewayRegistry(pool, mqtt) {
  try {
    return await publishGatewayRegistry(pool, mqtt);
  } catch (err) {
    console.error(`Failed to publish gateway registry: ${err.message}`);
    return { published: false, reason: err.message };
  }
}
