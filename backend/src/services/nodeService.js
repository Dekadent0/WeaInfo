import { getNodeById, insertNode, listNodes, updateNodeRecord } from '../repositories/nodeRepository.js';
import { parseNodeRegistration, parseNodeUpdate } from './nodeAdmin.js';

export async function listSensorNodes(pool) {
  return listNodes(pool);
}

export async function getSensorNode(pool, id) {
  return getNodeById(pool, id);
}

export async function registerSensorNode(pool, body) {
  const parsed = parseNodeRegistration(body);
  if (!parsed.ok) return parsed;

  try {
    const node = await insertNode(pool, parsed);
    return { ok: true, node };
  } catch (err) {
    if (err.code === '23505') {
      return { ok: false, status: 409, error: 'A node with this identifier is already registered.' };
    }
    throw err;
  }
}

export async function updateSensorNode(pool, id, body) {
  const parsed = parseNodeUpdate(body);
  if (!parsed.ok) return parsed;

  const current = await getNodeById(pool, id);
  if (!current) return { ok: false, status: 404, error: 'Node not found' };

  const node = await updateNodeRecord(pool, id, {
    name: parsed.name ?? current.name,
    enabled: parsed.enabled ?? current.enabled,
  });
  return { ok: true, node };
}
