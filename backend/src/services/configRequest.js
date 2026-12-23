import { MAX_INTERVAL_SEC, MIN_INTERVAL_SEC } from '../mqtt/configMessage.js';
import { normalizeSamplingMode } from '../mqtt/samplingCapabilities.js';

export function parseSamplingRequest(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Configuration body must be a JSON object.' };
  }
  if (Object.prototype.hasOwnProperty.call(body, 'revision')) {
    return { ok: false, error: 'The revision is assigned by the server.' };
  }
  const intervalSec = body.samplingIntervalSec;
  if (!Number.isInteger(intervalSec) || intervalSec < MIN_INTERVAL_SEC || intervalSec > MAX_INTERVAL_SEC) {
    return { ok: false, error: 'Sampling interval must be an integer from 5 to 3600 seconds.' };
  }
  const mode = normalizeSamplingMode(body.samplingMode);
  if (!mode.ok) return { ok: false, error: mode.reason };
  if (mode.value === 'adaptive_precision') {
    return { ok: false, error: 'adaptive_precision cannot be requested.' };
  }
  return { ok: true, intervalSec, samplingMode: mode.value };
}
