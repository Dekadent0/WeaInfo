import assert from 'node:assert/strict';
import test from 'node:test';
import { handleTelemetryMessage } from '../src/mqtt/handler.js';
import { isNewTelemetryPacket, validateTelemetry } from '../src/mqtt/validator.js';

const NODES = [
  { id: 'central-01', enabled: true, profile: 'weather' },
  { id: 'sensor-01', enabled: true, profile: 'weather' },
  { id: 'sensor-02', enabled: true, profile: 'air_quality' },
];

const centralPayload = {
  nodeId: 'central-01',
  temperature: 21.34,
  humidity: 58.42,
  pressure: 1015.11,
  batteryMv: 4120,
};

const sensorPayload = {
  nodeId: 'sensor-01',
  temperature: 20.48,
  humidity: 49.62,
  pressure: 1015.08,
  batteryMv: 4170,
};

const airQualityPayload = {
  nodeId: 'sensor-02',
  temperature: 21.4,
  humidity: 52.8,
  co2: 931,
  vocIndex: 120,
  batteryMv: 4100,
};

function validate(topic, payload, nodes = NODES) {
  return validateTelemetry({ topic, payload, nodes });
}

test('accepts a valid central node payload', () => {
  const result = validate(
    'weather/nodes/central-01/telemetry',
    Buffer.from(JSON.stringify(centralPayload)),
  );

  assert.equal(result.ok, true);
  assert.deepEqual(result.value, {
    ...centralPayload,
    co2: null,
    vocIndex: null,
  });
});

test('accepts a valid sensor node payload', () => {
  const result = validate(
    'weather/nodes/sensor-01/telemetry',
    JSON.stringify(sensorPayload),
  );

  assert.equal(result.ok, true);
  assert.deepEqual(result.value, {
    ...sensorPayload,
    co2: null,
    vocIndex: null,
  });
});

test('accepts a valid air quality payload', () => {
  const result = validate(
    'weather/nodes/sensor-02/telemetry',
    airQualityPayload,
  );
  assert.equal(result.ok, true);
  assert.deepEqual(result.value, {
    nodeId: 'sensor-02',
    temperature: 21.4,
    humidity: 52.8,
    pressure: null,
    co2: 931,
    vocIndex: 120,
    batteryMv: 4100,
  });
});

test('accepts air quality telemetry without vocIndex during warm-up', () => {
  const payload = { ...airQualityPayload };
  delete payload.vocIndex;
  const result = validate('weather/nodes/sensor-02/telemetry', payload);
  assert.equal(result.ok, true);
  assert.equal(result.value.vocIndex, null);
  assert.equal(result.value.co2, 931);
  assert.equal(result.value.pressure, null);
});

test('rejects invalid JSON', () => {
  const result = validate('weather/nodes/central-01/telemetry', '{"temperature":');
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'Invalid JSON');
});

test('rejects a payload with a missing required property', () => {
  const incomplete = { ...centralPayload };
  delete incomplete.humidity;
  const result = validate('weather/nodes/central-01/telemetry', incomplete);
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'Missing required property: humidity');
});

test('rejects air quality telemetry without co2', () => {
  const incomplete = { ...airQualityPayload };
  delete incomplete.co2;
  const result = validate('weather/nodes/sensor-02/telemetry', incomplete);
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'Missing required property: co2');
});

test('rejects incorrect property types', () => {
  const result = validate('weather/nodes/central-01/telemetry', {
    ...centralPayload,
    temperature: '21.34',
  });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'Invalid type for temperature');
});

test('rejects a fractional battery millivolt value', () => {
  const result = validate('weather/nodes/central-01/telemetry', {
    ...centralPayload,
    batteryMv: 4120.5,
  });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'Invalid type for batteryMv');
});

test('rejects humidity outside 0 to 100', () => {
  const tooLow = validate('weather/nodes/sensor-01/telemetry', {
    ...sensorPayload,
    humidity: -0.01,
  });
  const tooHigh = validate('weather/nodes/sensor-01/telemetry', {
    ...sensorPayload,
    humidity: 100.01,
  });

  assert.equal(tooLow.ok, false);
  assert.equal(tooLow.reason, 'Humidity must be between 0 and 100');
  assert.equal(tooHigh.ok, false);
  assert.equal(tooHigh.reason, 'Humidity must be between 0 and 100');
});

test('accepts humidity at the boundaries of 0 and 100', () => {
  const dry = validate('weather/nodes/sensor-01/telemetry', { ...sensorPayload, humidity: 0 });
  const saturated = validate('weather/nodes/sensor-01/telemetry', {
    ...sensorPayload,
    humidity: 100,
  });
  assert.equal(dry.ok, true);
  assert.equal(dry.value.humidity, 0);
  assert.equal(saturated.ok, true);
  assert.equal(saturated.value.humidity, 100);
});

test('rejects telemetry when the node has been removed', () => {
  const result = validateTelemetry({
    topic: 'weather/nodes/sensor-01/telemetry',
    payload: sensorPayload,
    nodes: [
      { id: 'sensor-01', enabled: false, removed: true, profile: 'weather' },
    ],
  });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'Node "sensor-01" has been removed');
});

test('rejects telemetry when the node is disabled', () => {
  const result = validateTelemetry({
    topic: 'weather/nodes/sensor-01/telemetry',
    payload: sensorPayload,
    nodes: [
      { id: 'sensor-01', enabled: false, profile: 'weather' },
    ],
  });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'Node "sensor-01" is disabled');
});

test('rejects an unknown node identifier', () => {
  const result = validate('weather/nodes/sensor-99/telemetry', {
    ...sensorPayload,
    nodeId: 'sensor-99',
  });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'Unknown node identifier "sensor-99"');
});

test('rejects a mismatch between the topic and payload node identifiers', () => {
  const result = validate('weather/nodes/central-01/telemetry', sensorPayload);
  assert.equal(result.ok, false);
  assert.equal(
    result.reason,
    'Topic node identifier "central-01" does not match payload nodeId "sensor-01"',
  );
});

test('rejects non-finite numeric measurements', () => {
  for (const temperature of [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NaN]) {
    const result = validate('weather/nodes/central-01/telemetry', {
      ...centralPayload,
      temperature,
    });
    assert.equal(result.ok, false);
    assert.equal(result.reason, 'Non-finite numeric value for temperature');
  }
});

test('handler rejects malformed messages without throwing', async () => {
  const pool = {
    async query(sql) {
      if (String(sql).includes('FROM sensor_nodes')) {
        return {
          rows: [
            { id: 'central-01', enabled: true, profile: 'weather' },
            { id: 'sensor-01', enabled: true, profile: 'weather' },
          ],
        };
      }
      throw new Error(`Unexpected query: ${sql}`);
    },
  };

  const result = await handleTelemetryMessage(pool, {
    topic: 'weather/nodes/central-01/telemetry',
    payload: Buffer.from('{"temperature":'),
  });

  assert.equal(result.stored, false);
  assert.equal(result.reason, 'Invalid JSON');
});

test('does not treat retained packets as new measurements', () => {
  assert.equal(isNewTelemetryPacket({ retain: true }), false);
  assert.equal(isNewTelemetryPacket({ retain: false }), true);
  assert.equal(isNewTelemetryPacket(undefined), true);
});
