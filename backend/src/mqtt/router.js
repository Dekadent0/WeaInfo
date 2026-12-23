import { ingestConfigSet, ingestConfigState } from '../services/configService.js';
import { ingestRegistryState } from '../services/registryService.js';
import { REGISTRY_STATE_TOPIC } from './profiles.js';
import { handleTelemetryMessage } from './handler.js';
import { isNewTelemetryPacket } from './validator.js';

export async function routeMqttMessage(pool, { topic, payload, packet }) {
  if (topic === REGISTRY_STATE_TOPIC) {
    const result = await ingestRegistryState(pool, { topic, payload });
    if (!result.ok) console.warn(`Rejected gateway registry state on ${topic}: ${result.reason}`);
    return result;
  }
  if (typeof topic === 'string' && topic.endsWith('/config/state')) {
    const result = await ingestConfigState(pool, { topic, payload });
    if (!result.ok) console.warn(`Rejected configuration state on ${topic}: ${result.reason}`);
    return result;
  }
  if (typeof topic === 'string' && topic.endsWith('/config/set')) {
    const result = await ingestConfigSet(pool, { topic, payload });
    if (!result.ok) console.warn(`Rejected configuration command on ${topic}: ${result.reason}`);
    return result;
  }
  if (!isNewTelemetryPacket(packet)) {
    console.warn(`Ignoring retained telemetry on ${topic}`);
    return { stored: false, reason: 'retained' };
  }
  return handleTelemetryMessage(pool, { topic, payload });
}
