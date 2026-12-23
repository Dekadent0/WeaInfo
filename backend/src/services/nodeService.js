import { GATEWAY_NODE_ID, MAX_REMOTE_NODES } from '../mqtt/profiles.js';
import {
  getNodeById,
  getNodeRecord,
  insertNode,
  listNodes,
  markNodeRemoved,
  restoreNode,
  updateNodeRecord,
} from '../repositories/nodeRepository.js';
import { cancelPendingConfig } from '../repositories/configRepository.js';
import { countEnabledRemoteNodes } from '../repositories/registryRepository.js';
import { clearRetainedConfigCommand } from './configService.js';
import { parseNodeRegistration, parseNodeUpdate } from './nodeAdmin.js';
import { syncGatewayRegistry } from './registryService.js';

export async function listSensorNodes(pool) {
  return listNodes(pool);
}

export async function getSensorNode(pool, id) {
  return getNodeById(pool, id);
}

async function remoteCapacityAvailable(pool, { excludeId } = {}) {
  const count = await countEnabledRemoteNodes(pool, { excludeId });
  return count < MAX_REMOTE_NODES;
}

function capacityError() {
  return {
    ok: false,
    status: 409,
    error: `The gateway accepts at most ${MAX_REMOTE_NODES} enabled remote nodes.`,
  };
}

function profileLabel(profile) {
  return profile === 'air_quality' ? 'air quality' : 'weather';
}

async function publishRegistryAfterChange(pool, mqtt) {
  await syncGatewayRegistry(pool, mqtt);
}

export async function registerSensorNode(pool, body, mqtt) {
  const parsed = parseNodeRegistration(body);
  if (!parsed.ok) return parsed;

  const existing = await getNodeRecord(pool, parsed.nodeId);
  if (existing && !existing.removed) {
    return { ok: false, status: 409, error: 'A node with this identifier is already registered.' };
  }

  if (!(await remoteCapacityAvailable(pool))) {
    return capacityError();
  }

  if (existing?.removed) {
    if (existing.profile !== parsed.profile) {
      return {
        ok: false,
        status: 409,
        error: `This identifier was previously registered as a ${profileLabel(existing.profile)} node.`,
      };
    }

    const node = await restoreNode(pool, {
      ...parsed,
      deviceType: parsed.deviceTypeProvided ? parsed.deviceType : existing.deviceType,
    });
    if (!node) {
      return { ok: false, status: 409, error: 'A node with this identifier is already registered.' };
    }
    await clearRetainedConfigCommand(mqtt, node.id);
    await publishRegistryAfterChange(pool, mqtt);
    return { ok: true, node };
  }

  try {
    const node = await insertNode(pool, parsed);
    await publishRegistryAfterChange(pool, mqtt);
    return { ok: true, node };
  } catch (err) {
    if (err.code === '23505') {
      return { ok: false, status: 409, error: 'A node with this identifier is already registered.' };
    }
    throw err;
  }
}

export async function updateSensorNode(pool, id, body, mqtt) {
  const parsed = parseNodeUpdate(body);
  if (!parsed.ok) return parsed;

  const current = await getNodeById(pool, id);
  if (!current) return { ok: false, status: 404, error: 'Node not found' };

  const nextEnabled = parsed.enabled ?? current.enabled;
  if (
    id !== GATEWAY_NODE_ID
    && current.enabled === false
    && nextEnabled === true
    && !(await remoteCapacityAvailable(pool, { excludeId: id }))
  ) {
    return capacityError();
  }

  const node = await updateNodeRecord(pool, id, {
    name: parsed.name ?? current.name,
    enabled: nextEnabled,
  });

  if (id !== GATEWAY_NODE_ID && parsed.enabled !== undefined && parsed.enabled !== current.enabled) {
    await publishRegistryAfterChange(pool, mqtt);
  }

  return { ok: true, node };
}

export async function removeSensorNode(pool, id, mqtt) {
  if (id === GATEWAY_NODE_ID) {
    return { ok: false, status: 409, error: 'The central node cannot be removed.' };
  }

  const current = await getNodeById(pool, id);
  if (!current) return { ok: false, status: 404, error: 'Node not found' };

  await cancelPendingConfig(pool, id);
  const node = await markNodeRemoved(pool, id);
  if (!node) return { ok: false, status: 404, error: 'Node not found' };

  await clearRetainedConfigCommand(mqtt, id);
  await publishRegistryAfterChange(pool, mqtt);
  return { ok: true, node };
}
