import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { handleTelemetryMessage } from '../src/mqtt/handler.js';
import { validateTelemetry } from '../src/mqtt/validator.js';
import { listNodeIds } from '../src/repositories/nodeRepository.js';
import { parseDisplayName, parseNodeRegistration } from '../src/services/nodeAdmin.js';

function nodeRow(values) {
  return {
    id: values.id,
    name: values.name,
    device_type: values.deviceType,
    profile: values.profile ?? 'weather',
    last_seen: values.lastSeen ?? null,
    created_at: values.createdAt ?? new Date('2026-11-30T23:39:26.820Z'),
    enabled: values.enabled !== false,
    removed_at: values.removedAt ?? null,
    applied_interval_s: values.appliedIntervalSec ?? null,
    desired_interval_s: values.desiredIntervalSec ?? values.appliedIntervalSec ?? null,
    applied_sampling_mode: values.appliedSamplingMode ?? (values.appliedIntervalSec == null ? null : 'fixed'),
    desired_sampling_mode: values.desiredSamplingMode ?? (values.desiredIntervalSec == null && values.appliedIntervalSec == null ? null : 'fixed'),
    config_revision: values.desiredRevision ?? values.appliedRevision ?? null,
    applied_revision: values.appliedRevision ?? null,
  };
}

function createRegistry(initial) {
  const nodes = initial.map((node) => nodeRow(node));
  const queries = [];
  return {
    nodes,
    queries,
    async query(sql, params = []) {
      queries.push({ sql, params });
      if (sql.includes('INSERT INTO sensor_nodes')) {
        if (nodes.some((node) => node.id === params[0])) {
          const error = new Error('duplicate key');
          error.code = '23505';
          throw error;
        }
        const created = nodeRow({
          id: params[0],
          name: params[1],
          deviceType: params[2],
          profile: params[3],
          createdAt: new Date('2026-12-14T00:00:00.000Z'),
          enabled: true,
        });
        nodes.push(created);
        return { rows: [created], rowCount: 1 };
      }
      if (sql.includes('COUNT(*)')) {
        const count = nodes.filter((node) => (
          node.enabled !== false
          && node.removed_at == null
          && node.id !== 'central-01'
          && (params[1] == null || node.id !== params[1])
        )).length;
        return { rows: [{ count }], rowCount: 1 };
      }
      if (sql.includes('FROM gateway_registry') || sql.includes('INSERT INTO gateway_registry')) {
        return {
          rows: [{
            gateway_id: 'central-01',
            applied_nodes: null,
            publish_failed: false,
            updated_at: null,
            confirmed_at: null,
          }],
          rowCount: 1,
        };
      }
      if (sql.includes('SELECT id, profile') && sql.includes('enabled = TRUE')) {
        return {
          rows: nodes
            .filter((node) => node.enabled !== false && node.removed_at == null && node.id !== 'central-01')
            .map((node) => ({ id: node.id, profile: node.profile })),
        };
      }
      if (sql.includes('desired_interval_s = applied_interval_s')) {
        const node = nodes.find((entry) => entry.id === params[0]);
        if (
          node
          && node.applied_interval_s != null
          && node.applied_revision != null
          && node.config_revision != null
          && node.config_revision > node.applied_revision
        ) {
          node.desired_interval_s = node.applied_interval_s;
          node.desired_sampling_mode = node.applied_sampling_mode ?? 'fixed';
          node.config_revision = node.applied_revision;
        }
        return { rows: [], rowCount: node ? 1 : 0 };
      }
      if (sql.includes('removed_at = $2')) {
        const node = nodes.find((entry) => entry.id === params[0] && entry.removed_at == null);
        if (!node) return { rows: [], rowCount: 0 };
        node.removed_at = params[1];
        node.enabled = false;
        return { rows: [node], rowCount: 1 };
      }
      if (sql.includes('removed_at = NULL')) {
        const node = nodes.find((entry) => entry.id === params[0] && entry.removed_at != null);
        if (!node) return { rows: [], rowCount: 0 };
        node.name = params[1];
        node.device_type = params[2];
        node.enabled = true;
        node.removed_at = null;
        return { rows: [node], rowCount: 1 };
      }
      if (sql.includes('UPDATE sensor_nodes')) {
        const node = nodes.find((entry) => entry.id === params[0] && entry.removed_at == null);
        if (!node) return { rows: [], rowCount: 0 };
        node.name = params[1];
        node.enabled = params[2];
        return { rows: [node], rowCount: 1 };
      }
      if (sql.includes('SELECT id, enabled, profile')) {
        return {
          rows: nodes.map((node) => ({
            id: node.id,
            enabled: node.enabled,
            profile: node.profile,
            removed_at: node.removed_at,
          })),
        };
      }
      if (sql.includes('WHERE id = $1') && sql.includes('removed_at IS NULL')) {
        const node = nodes.find((entry) => entry.id === params[0] && entry.removed_at == null);
        return { rows: node ? [node] : [], rowCount: node ? 1 : 0 };
      }
      if (sql.includes('WHERE id = $1')) {
        const node = nodes.find((entry) => entry.id === params[0]);
        return { rows: node ? [node] : [], rowCount: node ? 1 : 0 };
      }
      if (sql.includes('FROM sensor_nodes')) {
        const active = nodes.filter((node) => node.removed_at == null);
        return { rows: active, rowCount: active.length };
      }
      throw new Error(`Unexpected query: ${sql}`);
    },
  };
}

function listen(app) {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => resolve(server));
  });
}

function close(server) {
  return new Promise((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
}

function request(server, path, { method = 'GET', body } = {}) {
  const { port } = server.address();
  return new Promise((resolve, reject) => {
    const payload = body == null ? null : JSON.stringify(body);
    const req = http.request({
      hostname: '127.0.0.1',
      port,
      path,
      method,
      headers: payload
        ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }
        : undefined,
    }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve({
          status: res.statusCode,
          body: text ? JSON.parse(text) : null,
        });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

const seeded = [
  { id: 'central-01', name: 'Central node', deviceType: 'ESP32-C3', profile: 'weather', enabled: true },
  { id: 'sensor-01', name: 'Sensor node 01', deviceType: 'nRF52840', profile: 'weather', enabled: true },
];

test('rejects invalid registration data before touching the database', () => {
  assert.equal(parseNodeRegistration(null).ok, false);
  assert.match(parseNodeRegistration({ nodeId: 'bad id', deviceType: 'nRF52840', name: 'Room' }).error, /identifier/);
  assert.equal(parseNodeRegistration({
    nodeId: 'sensor-02',
    profile: 'weather',
    name: 'Room',
  }).deviceType, 'nRF52840');
  assert.match(parseNodeRegistration({
    nodeId: 'sensor-02',
    deviceType: '???',
    profile: 'weather',
    name: 'Room',
  }).error, /device type/);
  assert.match(parseNodeRegistration({
    nodeId: 'sensor-02',
    deviceType: 'nRF52840',
    profile: 'weather',
    name: '   ',
  }).error, /display name/);
  assert.match(parseNodeRegistration({
    nodeId: 'sensor-02',
    deviceType: 'nRF52840',
    name: 'Bedroom',
  }).error, /profile/);
  assert.match(parseNodeRegistration({
    nodeId: 'central-01',
    deviceType: 'ESP32-C3',
    profile: 'weather',
    name: 'Gateway',
  }).error, /sensor-01 through sensor-99/);
  assert.match(parseDisplayName('x'.repeat(81)).error, /80/);
  assert.equal(parseNodeRegistration({
    nodeId: 'sensor-02',
    deviceType: 'nRF52840',
    profile: 'air_quality',
    name: 'Bedroom',
  }).ok, true);
});

test('registers a node and rejects a duplicate identifier', async () => {
  const pool = createRegistry(seeded);
  const app = createApp({
    pool,
    mqtt: { connected: false },
    authorize: (_req, _res, next) => next(),
  });
  const server = await listen(app);
  try {
    const created = await request(server, '/api/nodes', {
      method: 'POST',
      body: { nodeId: 'sensor-02', deviceType: 'nRF52840', profile: 'air_quality', name: 'Bedroom' },
    });
    assert.equal(created.status, 201);
    assert.equal(created.body.id, 'sensor-02');
    assert.equal(created.body.name, 'Bedroom');
    assert.equal(created.body.deviceType, 'nRF52840');
    assert.equal(created.body.profile, 'air_quality');
    assert.equal(created.body.enabled, true);
    assert.equal(created.body.lastSeen, null);

    const duplicate = await request(server, '/api/nodes', {
      method: 'POST',
      body: { nodeId: 'sensor-02', deviceType: 'nRF52840', profile: 'air_quality', name: 'Again' },
    });
    assert.equal(duplicate.status, 409);
    assert.match(duplicate.body.error, /already registered/);

    const listed = await request(server, '/api/nodes');
    assert.equal(listed.body.nodes.some((node) => node.id === 'sensor-02'), true);
  } finally {
    await close(server);
  }
});

test('registers a remote node without a device type by using the supported default', async () => {
  const pool = createRegistry(seeded);
  const app = createApp({
    pool,
    mqtt: { connected: false },
    authorize: (_req, _res, next) => next(),
  });
  const server = await listen(app);
  try {
    const created = await request(server, '/api/nodes', {
      method: 'POST',
      body: { nodeId: 'sensor-03', profile: 'weather', name: 'Hall' },
    });
    assert.equal(created.status, 201);
    assert.equal(created.body.deviceType, 'nRF52840');
    assert.equal(created.body.profile, 'weather');
  } finally {
    await close(server);
  }
});

test('renames a node without changing its identifier or measurements', async () => {
  const pool = createRegistry(seeded);
  const app = createApp({
    pool,
    mqtt: { connected: false },
    authorize: (_req, _res, next) => next(),
  });
  const server = await listen(app);
  try {
    const renamed = await request(server, '/api/nodes/central-01', {
      method: 'PATCH',
      body: { name: 'Living room' },
    });
    assert.equal(renamed.status, 200);
    assert.equal(renamed.body.id, 'central-01');
    assert.equal(renamed.body.name, 'Living room');
    assert.equal(renamed.body.enabled, true);

    const update = pool.queries.find((entry) => entry.sql.includes('UPDATE sensor_nodes'));
    assert.ok(update);
    assert.doesNotMatch(update.sql, /measurements/);
    assert.equal(update.params[0], 'central-01');
    assert.equal(pool.queries.some((entry) => /DELETE|INSERT INTO measurements/i.test(entry.sql)), false);

    const empty = await request(server, '/api/nodes/central-01', {
      method: 'PATCH',
      body: { name: '  ' },
    });
    assert.equal(empty.status, 400);
    assert.equal(pool.nodes.find((node) => node.id === 'central-01').name, 'Living room');
  } finally {
    await close(server);
  }
});

test('disables a node and still lists it for historical export', async () => {
  const pool = createRegistry(seeded);
  const app = createApp({
    pool,
    mqtt: { connected: false },
    authorize: (_req, _res, next) => next(),
  });
  const server = await listen(app);
  try {
    const disabled = await request(server, '/api/nodes/sensor-01', {
      method: 'PATCH',
      body: { enabled: false },
    });
    assert.equal(disabled.status, 200);
    assert.equal(disabled.body.id, 'sensor-01');
    assert.equal(disabled.body.enabled, false);

    const enabledAgain = await request(server, '/api/nodes/sensor-01', {
      method: 'PATCH',
      body: { enabled: true },
    });
    assert.equal(enabledAgain.body.enabled, true);

    const invalid = await request(server, '/api/nodes/sensor-01', {
      method: 'PATCH',
      body: { enabled: 'no' },
    });
    assert.equal(invalid.status, 400);
  } finally {
    await close(server);
  }

  let exportSql = '';
  await listNodeIds({
    async query(sql) {
      exportSql = sql;
      return { rows: [{ id: 'sensor-01' }] };
    },
  });
  assert.match(exportSql, /SELECT id\s+FROM sensor_nodes/);
  assert.match(exportSql, /removed_at IS NULL/);
  assert.doesNotMatch(exportSql, /enabled/);
});

test('rejects telemetry from an unknown node and from a disabled node', async () => {
  const unknown = validateTelemetry({
    topic: 'weather/nodes/sensor-99/telemetry',
    payload: {
      nodeId: 'sensor-99',
      temperature: 20,
      humidity: 40,
      pressure: 1000,
      batteryMv: 4000,
    },
    nodes: [{ id: 'sensor-01', enabled: true, profile: 'weather' }],
  });
  assert.equal(unknown.ok, false);
  assert.match(unknown.reason, /Unknown node identifier/);

  const disabled = validateTelemetry({
    topic: 'weather/nodes/sensor-01/telemetry',
    payload: {
      nodeId: 'sensor-01',
      temperature: 20,
      humidity: 40,
      pressure: 1000,
      batteryMv: 4000,
    },
    nodes: [{ id: 'sensor-01', enabled: false, profile: 'weather' }],
  });
  assert.equal(disabled.ok, false);
  assert.match(disabled.reason, /disabled/);

  const pool = createRegistry([
    { id: 'sensor-01', name: 'Sensor node 01', deviceType: 'nRF52840', profile: 'weather', enabled: false },
  ]);
  const result = await handleTelemetryMessage(pool, {
    topic: 'weather/nodes/sensor-01/telemetry',
    payload: Buffer.from(JSON.stringify({
      nodeId: 'sensor-01',
      temperature: 20,
      humidity: 40,
      pressure: 1000,
      batteryMv: 4000,
    })),
  });
  assert.equal(result.stored, false);
  assert.match(result.reason, /disabled/);
  assert.equal(pool.queries.some((entry) => entry.sql.includes('INSERT INTO measurements')), false);
});

function createMqtt() {
  const publishes = [];
  return {
    publishes,
    isConnected() {
      return true;
    },
    async publish(topic, payload, options) {
      publishes.push({
        topic,
        payload: payload === '' ? '' : JSON.parse(payload),
        options,
      });
    },
  };
}

test('removes a remote node without deleting historical measurements', async () => {
  const pool = createRegistry([
    ...seeded,
    {
      id: 'sensor-02',
      name: 'Air Quality Sensor',
      deviceType: 'nRF52840',
      profile: 'air_quality',
      enabled: true,
      appliedIntervalSec: 60,
      appliedRevision: 1,
      desiredIntervalSec: 15,
      desiredRevision: 2,
    },
  ]);
  const mqtt = createMqtt();
  const app = createApp({
    pool,
    mqtt,
    authorize: (_req, _res, next) => next(),
  });
  const server = await listen(app);
  try {
    const removed = await request(server, '/api/nodes/sensor-02', { method: 'DELETE' });
    assert.equal(removed.status, 200);
    assert.equal(removed.body.id, 'sensor-02');
    assert.equal(removed.body.removed, true);

    const listed = await request(server, '/api/nodes');
    assert.equal(listed.body.nodes.some((node) => node.id === 'sensor-02'), false);
    assert.equal(pool.nodes.find((node) => node.id === 'sensor-02').removed_at != null, true);
    assert.equal(pool.queries.some((entry) => /DELETE FROM|INSERT INTO measurements/i.test(entry.sql)), false);

    const missing = await request(server, '/api/nodes/sensor-02');
    assert.equal(missing.status, 404);

    const registryPublish = mqtt.publishes.find((entry) => entry.topic.includes('/nodes/set'));
    assert.ok(registryPublish);
    assert.deepEqual(registryPublish.options, { qos: 1, retain: true });
    assert.deepEqual(registryPublish.payload, {
      nodes: [{ nodeId: 'sensor-01', profile: 'weather' }],
    });
    const cleared = mqtt.publishes.find((entry) => entry.topic === 'weather/nodes/sensor-02/config/set');
    assert.ok(cleared);
    assert.equal(cleared.payload, '');
    assert.deepEqual(cleared.options, { qos: 1, retain: true });
  } finally {
    await close(server);
  }
});

test('does not allow removal of the central node', async () => {
  const pool = createRegistry(seeded);
  const app = createApp({
    pool,
    mqtt: createMqtt(),
    authorize: (_req, _res, next) => next(),
  });
  const server = await listen(app);
  try {
    const removed = await request(server, '/api/nodes/central-01', { method: 'DELETE' });
    assert.equal(removed.status, 409);
    assert.match(removed.body.error, /central node cannot be removed/);
    assert.equal(pool.nodes.find((node) => node.id === 'central-01').removed_at, null);
  } finally {
    await close(server);
  }
});

test('re-registers a removed node and restores its stored identity', async () => {
  const pool = createRegistry([
    ...seeded,
    {
      id: 'sensor-02',
      name: 'Old name',
      deviceType: 'nRF52840',
      profile: 'air_quality',
      enabled: false,
      removedAt: new Date('2026-12-22T00:00:00.000Z'),
      lastSeen: new Date('2026-12-21T12:00:00.000Z'),
    },
  ]);
  const mqtt = createMqtt();
  const app = createApp({
    pool,
    mqtt,
    authorize: (_req, _res, next) => next(),
  });
  const server = await listen(app);
  try {
    const mismatch = await request(server, '/api/nodes', {
      method: 'POST',
      body: { nodeId: 'sensor-02', deviceType: 'nRF52840', profile: 'weather', name: 'Wrong profile' },
    });
    assert.equal(mismatch.status, 409);
    assert.match(mismatch.body.error, /air quality/);

    const restored = await request(server, '/api/nodes', {
      method: 'POST',
      body: { nodeId: 'sensor-02', deviceType: 'nRF52840', profile: 'air_quality', name: 'Air Quality Sensor' },
    });
    assert.equal(restored.status, 201);
    assert.equal(restored.body.id, 'sensor-02');
    assert.equal(restored.body.name, 'Air Quality Sensor');
    assert.equal(restored.body.profile, 'air_quality');
    assert.equal(restored.body.enabled, true);
    assert.equal(pool.nodes.filter((node) => node.id === 'sensor-02').length, 1);
    assert.equal(pool.queries.some((entry) => entry.sql.includes('INSERT INTO sensor_nodes')), false);

    const listed = await request(server, '/api/nodes');
    assert.equal(listed.body.nodes.some((node) => node.id === 'sensor-02'), true);

    const registryPublish = mqtt.publishes.find((entry) => entry.topic.includes('/nodes/set'));
    assert.ok(registryPublish);
    assert.equal(registryPublish.payload.nodes.some((node) => node.nodeId === 'sensor-02'), true);
    assert.equal(mqtt.publishes.some((entry) => entry.payload && entry.payload.samplingIntervalSec), false);
    const cleared = mqtt.publishes.find((entry) => entry.topic === 'weather/nodes/sensor-02/config/set');
    assert.ok(cleared);
    assert.equal(cleared.payload, '');
  } finally {
    await close(server);
  }
});

test('rejects telemetry from a removed node', async () => {
  const removed = validateTelemetry({
    topic: 'weather/nodes/sensor-02/telemetry',
    payload: {
      nodeId: 'sensor-02',
      temperature: 20,
      humidity: 40,
      co2: 700,
      batteryMv: 4000,
    },
    nodes: [{ id: 'sensor-02', enabled: false, removed: true, profile: 'air_quality' }],
  });
  assert.equal(removed.ok, false);
  assert.match(removed.reason, /removed/);

  const pool = createRegistry([
    {
      id: 'sensor-02',
      name: 'Air Quality Sensor',
      deviceType: 'nRF52840',
      profile: 'air_quality',
      enabled: false,
      removedAt: new Date('2026-12-22T00:00:00.000Z'),
    },
  ]);
  const result = await handleTelemetryMessage(pool, {
    topic: 'weather/nodes/sensor-02/telemetry',
    payload: Buffer.from(JSON.stringify({
      nodeId: 'sensor-02',
      temperature: 20,
      humidity: 40,
      co2: 700,
      batteryMv: 4000,
    })),
  });
  assert.equal(result.stored, false);
  assert.match(result.reason, /removed/);
});

test('clears a retained configuration command when a configurable node is removed', async () => {
  const pool = createRegistry(seeded);
  const mqtt = createMqtt();
  const app = createApp({
    pool,
    mqtt,
    authorize: (_req, _res, next) => next(),
  });
  const server = await listen(app);
  try {
    const removed = await request(server, '/api/nodes/sensor-01', { method: 'DELETE' });
    assert.equal(removed.status, 200);
    const cleared = mqtt.publishes.find((entry) => entry.topic === 'weather/nodes/sensor-01/config/set');
    assert.ok(cleared);
    assert.equal(cleared.payload, '');
    assert.deepEqual(cleared.options, { qos: 1, retain: true });
    assert.equal(mqtt.publishes.some((entry) => entry.payload && entry.payload.samplingIntervalSec), false);
  } finally {
    await close(server);
  }
});
