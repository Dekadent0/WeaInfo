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
    last_seen: values.lastSeen ?? null,
    created_at: values.createdAt ?? new Date('2026-11-30T23:39:26.820Z'),
    enabled: values.enabled !== false,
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
          createdAt: new Date('2026-12-14T00:00:00.000Z'),
          enabled: true,
        });
        nodes.push(created);
        return { rows: [created], rowCount: 1 };
      }
      if (sql.includes('UPDATE sensor_nodes')) {
        const node = nodes.find((entry) => entry.id === params[0]);
        if (!node) return { rows: [], rowCount: 0 };
        node.name = params[1];
        node.enabled = params[2];
        return { rows: [node], rowCount: 1 };
      }
      if (sql.includes('SELECT id, enabled')) {
        return { rows: nodes.map((node) => ({ id: node.id, enabled: node.enabled })) };
      }
      if (sql.includes('WHERE id = $1')) {
        const node = nodes.find((entry) => entry.id === params[0]);
        return { rows: node ? [node] : [], rowCount: node ? 1 : 0 };
      }
      if (sql.includes('FROM sensor_nodes')) {
        return { rows: [...nodes], rowCount: nodes.length };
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
  { id: 'central-01', name: 'Central node', deviceType: 'ESP32-S3', enabled: true },
  { id: 'sensor-01', name: 'Sensor node 01', deviceType: 'nRF52840', enabled: true },
];

test('rejects invalid registration data before touching the database', () => {
  assert.equal(parseNodeRegistration(null).ok, false);
  assert.match(parseNodeRegistration({ nodeId: 'bad id', deviceType: 'nRF52840', name: 'Room' }).error, /identifier/);
  assert.match(parseNodeRegistration({ nodeId: 'sensor-02', deviceType: '', name: 'Room' }).error, /device type/);
  assert.match(parseNodeRegistration({ nodeId: 'sensor-02', deviceType: 'nRF52840', name: '   ' }).error, /display name/);
  assert.match(parseDisplayName('x'.repeat(81)).error, /80/);
  assert.equal(parseNodeRegistration({
    nodeId: 'sensor-02',
    deviceType: 'nRF52840',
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
      body: { nodeId: 'sensor-02', deviceType: 'nRF52840', name: 'Bedroom' },
    });
    assert.equal(created.status, 201);
    assert.equal(created.body.id, 'sensor-02');
    assert.equal(created.body.name, 'Bedroom');
    assert.equal(created.body.deviceType, 'nRF52840');
    assert.equal(created.body.enabled, true);
    assert.equal(created.body.lastSeen, null);

    const duplicate = await request(server, '/api/nodes', {
      method: 'POST',
      body: { nodeId: 'sensor-02', deviceType: 'nRF52840', name: 'Again' },
    });
    assert.equal(duplicate.status, 409);
    assert.match(duplicate.body.error, /already registered/);

    const listed = await request(server, '/api/nodes');
    assert.equal(listed.body.nodes.some((node) => node.id === 'sensor-02'), true);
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
  assert.match(exportSql, /SELECT id FROM sensor_nodes/);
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
    knownNodeIds: ['sensor-01'],
    disabledNodeIds: [],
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
    knownNodeIds: ['sensor-01'],
    disabledNodeIds: ['sensor-01'],
  });
  assert.equal(disabled.ok, false);
  assert.match(disabled.reason, /disabled/);

  const pool = createRegistry([
    { id: 'sensor-01', name: 'Sensor node 01', deviceType: 'nRF52840', enabled: false },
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
