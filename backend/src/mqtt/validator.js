const REQUIRED_FIELDS = ['nodeId', 'temperature', 'humidity', 'pressure', 'batteryMv'];
const INT4_MIN = -2147483648;
const INT4_MAX = 2147483647;

function reject(reason) {
  return { ok: false, reason };
}

function accept(value) {
  return { ok: true, value };
}

export function nodeIdFromTopic(topic) {
  if (typeof topic !== 'string') return null;
  const parts = topic.split('/');
  if (parts.length !== 4) return null;
  if (parts[0] !== 'weather' || parts[1] !== 'nodes' || parts[3] !== 'telemetry') return null;
  if (!parts[2] || parts[2] === '+' || parts[2] === '#') return null;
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

  if (payload && typeof payload === 'object') {
    return { ok: true, value: payload };
  }

  return reject('Invalid JSON');
}

function readNumber(data, field, { integer = false } = {}) {
  const value = data[field];
  if (typeof value !== 'number') {
    return reject(`Invalid type for ${field}`);
  }
  if (!Number.isFinite(value)) {
    return reject(`Non-finite numeric value for ${field}`);
  }
  if (integer && (!Number.isInteger(value) || value < INT4_MIN || value > INT4_MAX)) {
    return reject(`Invalid type for ${field}`);
  }
  return { ok: true, value };
}

/**
 * Validates one telemetry payload.
 * Extra JSON properties are ignored so later firmware fields can be added safely.
 * knownNodeIds comes from the database so new seeded nodes are accepted without a code change.
 */
export function validateTelemetry({ topic, payload, knownNodeIds, disabledNodeIds }) {
  const decoded = decodePayload(payload);
  if (!decoded.ok) return decoded;

  const data = decoded.value;
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return reject('Telemetry payload must be a JSON object');
  }

  for (const field of REQUIRED_FIELDS) {
    if (data[field] === undefined || data[field] === null) {
      return reject(`Missing required property: ${field}`);
    }
  }

  if (typeof data.nodeId !== 'string' || data.nodeId.length === 0) {
    return reject('Invalid type for nodeId');
  }

  const temperature = readNumber(data, 'temperature');
  if (!temperature.ok) return temperature;
  const humidity = readNumber(data, 'humidity');
  if (!humidity.ok) return humidity;
  const pressure = readNumber(data, 'pressure');
  if (!pressure.ok) return pressure;
  const batteryMv = readNumber(data, 'batteryMv', { integer: true });
  if (!batteryMv.ok) return batteryMv;

  if (humidity.value < 0 || humidity.value > 100) {
    return reject('Humidity must be between 0 and 100');
  }

  const topicNodeId = nodeIdFromTopic(topic);
  if (!topicNodeId) {
    return reject(`Unrecognized telemetry topic: ${String(topic)}`);
  }
  if (topicNodeId !== data.nodeId) {
    return reject(
      `Topic node identifier "${topicNodeId}" does not match payload nodeId "${data.nodeId}"`,
    );
  }

  const disabled = new Set(disabledNodeIds ?? []);
  if (disabled.has(data.nodeId)) {
    return reject(`Node "${data.nodeId}" is disabled`);
  }

  const known = new Set(knownNodeIds ?? []);
  if (!known.has(data.nodeId)) {
    return reject(`Unknown node identifier "${data.nodeId}"`);
  }

  return accept({
    nodeId: data.nodeId,
    temperature: temperature.value,
    humidity: humidity.value,
    pressure: pressure.value,
    batteryMv: batteryMv.value,
  });
}

/** Retained broker messages repeat an earlier publish and are not new samples. */
export function isNewTelemetryPacket(packet) {
  return !packet?.retain;
}
