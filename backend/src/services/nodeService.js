import { getNodeById, listNodes } from '../repositories/nodeRepository.js';

export async function listSensorNodes(pool) {
  return listNodes(pool);
}

export async function getSensorNode(pool, id) {
  return getNodeById(pool, id);
}
