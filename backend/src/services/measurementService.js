import { encodeCursor } from './cursor.js';
import { parseMeasurementQuery } from './measurementQuery.js';
import { getNodeById } from '../repositories/nodeRepository.js';
import {
  findLatestMeasurement,
  listMeasurements,
} from '../repositories/measurementRepository.js';

export { parseMeasurementQuery };

export async function getLatestMeasurement(pool, nodeId) {
  const node = await getNodeById(pool, nodeId);
  if (!node) return { error: 'not_found' };
  const measurement = await findLatestMeasurement(pool, nodeId);
  return { measurement };
}

export async function getMeasurementHistory(pool, nodeId, query) {
  const parsed = parseMeasurementQuery(query);
  if (!parsed.ok) return { error: 'invalid_query', message: parsed.error };

  const node = await getNodeById(pool, nodeId);
  if (!node) return { error: 'not_found' };

  const page = await listMeasurements(pool, {
    nodeId,
    limit: parsed.limit,
    from: parsed.from,
    to: parsed.to,
    cursor: parsed.cursor,
  });

  const last = page.measurements[page.measurements.length - 1];
  return {
    measurements: page.measurements,
    nextCursor: page.hasMore && last ? encodeCursor(last) : null,
  };
}
