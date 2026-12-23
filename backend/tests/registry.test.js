import assert from 'node:assert/strict';
import test from 'node:test';
import { REGISTRY_SET_TOPIC, REGISTRY_STATE_TOPIC } from '../src/mqtt/profiles.js';
import {
  normalizeRegistryNodes,
  validateRegistryState,
} from '../src/mqtt/registryMessage.js';
import { routeMqttMessage } from '../src/mqtt/router.js';
import {
  ingestRegistryState,
  publishGatewayRegistry,
} from '../src/services/registryService.js';

function createPool(nodes, registry = {}) {
  const state = {
    applied_nodes: registry.appliedNodes ?? null,
    publish_failed: registry.publishFailed === true,
    updated_at: registry.updatedAt ?? null,
    confirmed_at: registry.confirmedAt ?? null,
  };
  return {
    nodes,
    state,
    async query(sql, params = []) {
      const text = String(sql);
      if (text.includes('SELECT id, profile') && text.includes('enabled = TRUE')) {
        return {
          rows: nodes
            .filter((node) => node.enabled !== false && node.removed !== true && node.id !== 'central-01')
            .map((node) => ({ id: node.id, profile: node.profile })),
        };
      }
      if (text.includes('FROM gateway_registry')) {
        return {
          rows: [{
            gateway_id: 'central-01',
            applied_nodes: state.applied_nodes,
            publish_failed: state.publish_failed,
            updated_at: state.updated_at,
            confirmed_at: state.confirmed_at,
          }],
          rowCount: 1,
        };
      }
      if (text.includes('INSERT INTO gateway_registry') && text.includes('applied_nodes')) {
        state.applied_nodes = JSON.parse(params[1]);
        state.publish_failed = false;
        state.confirmed_at = params[2];
        return {
          rows: [{
            gateway_id: 'central-01',
            applied_nodes: state.applied_nodes,
            publish_failed: false,
            updated_at: state.updated_at,
            confirmed_at: state.confirmed_at,
          }],
          rowCount: 1,
        };
      }
      if (text.includes('INSERT INTO gateway_registry')) {
        state.publish_failed = params[1];
        state.updated_at = params[2];
        return { rows: [], rowCount: 1 };
      }
      throw new Error(text);
    },
  };
}

function createMqtt({ connected = true } = {}) {
  const publishes = [];
  return {
    publishes,
    isConnected() {
      return connected;
    },
    async publish(topic, payload, options) {
      publishes.push({ topic, payload: JSON.parse(payload), options });
    },
  };
}

const remoteNodes = [
  { id: 'central-01', profile: 'weather', enabled: true },
  { id: 'sensor-01', profile: 'weather', enabled: true },
  { id: 'sensor-02', profile: 'air_quality', enabled: true },
  { id: 'sensor-03', profile: 'weather', enabled: false },
];

test('accepts an empty registry and rejects invalid gateway snapshots', () => {
  assert.deepEqual(normalizeRegistryNodes([]).value, []);
  assert.equal(normalizeRegistryNodes([{ nodeId: 'central-01', profile: 'weather' }]).ok, false);
  assert.equal(normalizeRegistryNodes([{ nodeId: 'sensor-00', profile: 'weather' }]).ok, false);
  assert.equal(normalizeRegistryNodes([{ nodeId: 'sensor-01', profile: 'indoor' }]).ok, false);
  assert.equal(normalizeRegistryNodes(Array.from({ length: 9 }, (_, index) => ({
    nodeId: `sensor-${String(index + 1).padStart(2, '0')}`,
    profile: 'weather',
  }))).ok, false);
  assert.equal(validateRegistryState({
    topic: REGISTRY_STATE_TOPIC,
    payload: { nodes: [] },
  }).ok, true);
});

test('publishes a retained snapshot of enabled remote nodes and waits for acknowledgement', async () => {
  const pool = createPool(remoteNodes);
  const mqtt = createMqtt();
  const published = await publishGatewayRegistry(pool, mqtt);

  assert.equal(published.published, true);
  assert.equal(mqtt.publishes.length, 1);
  assert.equal(mqtt.publishes[0].topic, REGISTRY_SET_TOPIC);
  assert.deepEqual(mqtt.publishes[0].options, { qos: 1, retain: true });
  assert.deepEqual(mqtt.publishes[0].payload, {
    nodes: [
      { nodeId: 'sensor-01', profile: 'weather' },
      { nodeId: 'sensor-02', profile: 'air_quality' },
    ],
  });
  assert.equal(published.status, 'unknown');

  const ack = await ingestRegistryState(pool, {
    topic: REGISTRY_STATE_TOPIC,
    payload: mqtt.publishes[0].payload,
  });
  assert.equal(ack.ok, true);
  assert.equal(ack.registry.status, 'synchronized');
  assert.deepEqual(ack.registry.applied, mqtt.publishes[0].payload);
});

test('does not treat publication alone as confirmation', async () => {
  const pool = createPool(remoteNodes, {
    appliedNodes: [{ nodeId: 'sensor-01', profile: 'weather' }],
  });
  const mqtt = createMqtt();
  const published = await publishGatewayRegistry(pool, mqtt);
  assert.equal(published.published, true);
  assert.equal(published.status, 'pending');
});

test('records a failed registry publish without changing the applied snapshot', async () => {
  const pool = createPool(remoteNodes, {
    appliedNodes: [{ nodeId: 'sensor-01', profile: 'weather' }],
  });
  const mqtt = createMqtt({ connected: false });
  const published = await publishGatewayRegistry(pool, mqtt);
  assert.equal(published.published, false);
  assert.equal(pool.state.publish_failed, true);
  assert.deepEqual(pool.state.applied_nodes, [{ nodeId: 'sensor-01', profile: 'weather' }]);
});

test('omits removed nodes from the published registry snapshot', async () => {
  const pool = createPool([
    ...remoteNodes,
    { id: 'sensor-04', profile: 'weather', enabled: false, removed: true },
  ]);
  const mqtt = createMqtt();
  const published = await publishGatewayRegistry(pool, mqtt);
  assert.equal(published.published, true);
  assert.equal(mqtt.publishes[0].payload.nodes.some((node) => node.nodeId === 'sensor-04'), false);
  assert.equal(published.status, 'unknown');
});

test('routes retained registry acknowledgements separately from telemetry', async () => {
  const pool = createPool(remoteNodes);
  const result = await routeMqttMessage(pool, {
    topic: REGISTRY_STATE_TOPIC,
    payload: Buffer.from(JSON.stringify({
      nodes: [
        { nodeId: 'sensor-02', profile: 'air_quality' },
        { nodeId: 'sensor-01', profile: 'weather' },
      ],
    })),
    packet: { retain: true },
  });
  assert.equal(result.ok, true);
  assert.equal(result.registry.status, 'synchronized');
});
