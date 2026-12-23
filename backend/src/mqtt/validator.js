import { profileForNode } from './profiles.js';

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

function requireFields(data, fields) {
  for (const field of fields) {
    if (data[field] === undefined || data[field] === null) {
      return reject(`Missing required property: ${field}`);
    }
  }
  return { ok: true };
}

function indexNodes(nodes, knownNodeIds, disabledNodeIds) {
  if (Array.isArray(nodes)) {
    return new Map(nodes.map((node) => [node.id, node]));
  }
  const disabled = new Set(disabledNodeIds ?? []);
  return new Map((knownNodeIds ?? []).map((id) => [id, {
    id,
    enabled: !disabled.has(id),
    profile: profileForNode(id),
  }]));
}

/**
 * Validates one telemetry payload.
 * Extra JSON properties are ignored so later firmware fields can be added safely.
 * Node profiles come from the database so weather and air-quality payloads stay distinct.
 */
export function validateTelemetry({
  topic,
  payload,
  nodes,
  knownNodeIds,
  disabledNodeIds,
}) {
  const decoded = decodePayload(payload);
  if (!decoded.ok) return decoded;

  const data = decoded.value;
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return reject('Telemetry payload must be a JSON object');
  }

  if (typeof data.nodeId !== 'string' || data.nodeId.length === 0) {
    if (data.nodeId === undefined || data.nodeId === null) {
      return reject('Missing required property: nodeId');
    }
    return reject('Invalid type for nodeId');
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

  const registered = indexNodes(nodes, knownNodeIds, disabledNodeIds);
  const node = registered.get(data.nodeId);
  if (!node) {
    return reject(`Unknown node identifier "${data.nodeId}"`);
  }
  if (node.removed === true) {
    return reject(`Node "${data.nodeId}" has been removed`);
  }
  if (node.enabled === false) {
    return reject(`Node "${data.nodeId}" is disabled`);
  }

  const profile = profileForNode(node.id, node.profile);
  if (!profile) {
    return reject(`Node "${data.nodeId}" has an unsupported profile`);
  }

  const required = profile === 'air_quality'
    ? ['temperature', 'humidity', 'co2', 'batteryMv']
    : ['temperature', 'humidity', 'pressure', 'batteryMv'];
  const missing = requireFields(data, required);
  if (!missing.ok) return missing;

  const temperature = readNumber(data, 'temperature');
  if (!temperature.ok) return temperature;
  const humidity = readNumber(data, 'humidity');
  if (!humidity.ok) return humidity;
  const batteryMv = readNumber(data, 'batteryMv', { integer: true });
  if (!batteryMv.ok) return batteryMv;

  if (humidity.value < 0 || humidity.value > 100) {
    return reject('Humidity must be between 0 and 100');
  }

  let pressure = null;
  let co2 = null;
  let vocIndex = null;

  if (profile === 'weather') {
    const pressureValue = readNumber(data, 'pressure');
    if (!pressureValue.ok) return pressureValue;
    pressure = pressureValue.value;
  } else {
    const co2Value = readNumber(data, 'co2');
    if (!co2Value.ok) return co2Value;
    if (co2Value.value < 0) {
      return reject('CO2 must be greater than or equal to 0');
    }
    co2 = co2Value.value;
    if (data.vocIndex !== undefined && data.vocIndex !== null) {
      const vocValue = readNumber(data, 'vocIndex');
      if (!vocValue.ok) return vocValue;
      vocIndex = vocValue.value;
    }
  }

  return accept({
    nodeId: data.nodeId,
    temperature: temperature.value,
    humidity: humidity.value,
    pressure,
    co2,
    vocIndex,
    batteryMv: batteryMv.value,
  });
}

/** Retained broker messages repeat an earlier publish and are not new samples. */
export function isNewTelemetryPacket(packet) {
  return !packet?.retain;
}
