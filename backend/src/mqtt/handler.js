import { listIngestionNodes } from '../repositories/nodeRepository.js';
import { saveMeasurement } from '../repositories/measurementRepository.js';
import { validateTelemetry } from './validator.js';

/**
 * Firmware does not send unique message identifiers yet, so a repeated publish is stored
 * as another row. A message is not saved when validation fails or the database is unavailable.
 */
export async function handleTelemetryMessage(pool, { topic, payload }) {
  const admission = await listIngestionNodes(pool);
  const validation = validateTelemetry({ topic, payload, ...admission });
  if (!validation.ok) {
    console.warn(`Rejected telemetry on ${topic}: ${validation.reason}`);
    return { stored: false, reason: validation.reason };
  }

  const receivedAt = new Date();
  const measurement = await saveMeasurement(pool, {
    ...validation.value,
    receivedAt,
  });

  console.log(
    `Stored measurement ${measurement.id} for ${measurement.nodeId} at ${measurement.receivedAt}`,
  );
  return { stored: true, measurement };
}
