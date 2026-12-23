import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { classifyAuthError } from '../src/auth/supabaseAuth.js';
import { createRequireOwner, rejectWithoutAuthService } from '../src/auth/requireOwner.js';
import { handleTelemetryMessage } from '../src/mqtt/handler.js';

const OWNER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

const PROTECTED = [
  ['GET', '/api/access'],
  ['GET', '/api/health'],
  ['GET', '/api/nodes'],
  ['POST', '/api/nodes'],
  ['GET', '/api/nodes/central-01'],
  ['PATCH', '/api/nodes/central-01'],
  ['GET', '/api/nodes/central-01/latest'],
  ['GET', '/api/nodes/central-01/measurements'],
  ['GET', '/api/nodes/central-01/config'],
  ['PATCH', '/api/nodes/central-01/config'],
  ['GET', '/api/measurements/export?nodes=central-01'],
  ['GET', '/api/measurements/chart?nodeIds=central-01&metric=temperature&range=24h'],
];

function dataPool() {
  return {
    async query(sql) {
      if (String(sql).includes('SELECT 1')) return { rows: [{ ok: 1 }], rowCount: 1 };
      if (String(sql).includes('sensor_nodes')) return { rows: [], rowCount: 0 };
      if (String(sql).includes('measurements')) return { rows: [], rowCount: 0 };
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

function request(server, path, { method = 'GET', token, body } = {}) {
  const { port } = server.address();
  const payload = body == null ? null : JSON.stringify(body);
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: '127.0.0.1',
      port,
      path,
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(payload ? {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload),
        } : {}),
      },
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

function appFor(getUser, authorizedUserId = OWNER) {
  return createApp({
    pool: dataPool(),
    mqtt: { isConnected: () => true },
    authorize: createRequireOwner({ getUser, authorizedUserId }),
  });
}

test('classifies expired and invalid tokens separately from an auth outage', () => {
  assert.equal(classifyAuthError({
    name: 'AuthApiError',
    status: 401,
    message: 'invalid JWT: token is expired',
  }), 'unauthorized');
  assert.equal(classifyAuthError({
    name: 'AuthApiError',
    status: 403,
    message: 'invalid JWT',
  }), 'unauthorized');
  assert.equal(classifyAuthError({
    name: 'AuthRetryableFetchError',
    message: 'Failed to fetch',
  }), 'unavailable');
  assert.equal(classifyAuthError({ status: 503, message: 'unavailable' }), 'unavailable');
});

test('rejects protected routes when the access token is missing or rejected', async () => {
  const seen = [];
  const getUser = async (token) => {
    seen.push(token);
    const error = new Error('Unauthorized');
    error.code = token === 'down' ? 'auth_unavailable' : 'unauthorized';
    throw error;
  };
  const app = appFor(getUser);
  const server = await listen(app);
  try {
    for (const [method, path] of PROTECTED) {
      const missing = await request(server, path, { method, body: method === 'GET' ? undefined : {} });
      assert.equal(missing.status, 401, path);
      assert.equal(missing.body.error, 'Unauthorized');
    }
    assert.equal(seen.length, 0);

    const invalid = await request(server, '/api/nodes', { token: 'invalid' });
    assert.equal(invalid.status, 401);

    const expired = await request(server, '/api/nodes', { token: 'expired' });
    assert.equal(expired.status, 401);

    const down = await request(server, '/api/nodes', { token: 'down' });
    assert.equal(down.status, 503);
    assert.equal(down.body.error, 'Authentication service unavailable');

    const root = await request(server, '/');
    assert.equal(root.status, 200);
    assert.equal(root.body.database, undefined);
    assert.equal(root.body.mqtt, undefined);
  } finally {
    await close(server);
  }
});

test('allows only the configured owner and denies everyone else', async () => {
  const getUser = async (token) => ({ id: token === 'owner' ? OWNER : OTHER });
  const app = appFor(getUser);
  const server = await listen(app);
  try {
    const stranger = await request(server, '/api/nodes', { token: 'stranger' });
    assert.equal(stranger.status, 403);
    assert.equal(stranger.body.error, 'Access denied');

    const nodes = await request(server, '/api/nodes', { token: 'owner' });
    assert.equal(nodes.status, 200);
    assert.deepEqual(nodes.body.nodes, []);

    const access = await request(server, '/api/access', { token: 'owner' });
    assert.deepEqual(access.body, { authorized: true });

    const health = await request(server, '/api/health', { token: 'owner' });
    assert.equal(health.status, 200);
    assert.equal(health.body.database, 'ok');

    const created = await request(server, '/api/nodes', { method: 'POST', token: 'owner', body: {} });
    assert.equal(created.status, 400);

    const renamed = await request(server, '/api/nodes/central-01', {
      method: 'PATCH',
      token: 'owner',
      body: {},
    });
    assert.equal(renamed.status, 400);

    const config = await request(server, '/api/nodes/central-01/config', {
      method: 'PATCH',
      token: 'owner',
      body: { samplingIntervalSec: 15, revision: 4 },
    });
    assert.equal(config.status, 400);

    const exported = await request(server, '/api/measurements/export?nodes=central-01', { token: 'owner' });
    assert.equal(exported.status, 400);
  } finally {
    await close(server);
  }
});

test('denies a valid user when the owner id is missing or not a UUID', async () => {
  const getUser = async () => ({ id: OWNER });
  for (const authorizedUserId of ['', 'not-a-uuid']) {
    const app = appFor(getUser, authorizedUserId);
    const server = await listen(app);
    try {
      const response = await request(server, '/api/nodes', { token: 'owner' });
      assert.equal(response.status, 403);
    } finally {
      await close(server);
    }
  }

  const mixedCase = appFor(async () => ({ id: OWNER.toUpperCase() }), OWNER);
  const server = await listen(mixedCase);
  try {
    const response = await request(server, '/api/access', { token: 'owner' });
    assert.equal(response.status, 200);
  } finally {
    await close(server);
  }
});

test('stores telemetry without an authenticated frontend session', async () => {
  const client = {
    async query(sql) {
      if (String(sql).includes('INSERT INTO measurements')) {
        return {
          rows: [{
            id: '1',
            node_id: 'sensor-01',
            received_at: new Date('2026-12-14T00:00:00.000Z'),
            temperature: 20,
            humidity: 40,
            pressure: 1000,
            co2: null,
            voc_index: null,
            battery_mv: 4000,
          }],
          rowCount: 1,
        };
      }
      return { rows: [], rowCount: 0 };
    },
    release() {},
  };
  const pool = {
    async connect() {
      return client;
    },
    async query(sql) {
      if (String(sql).includes('SELECT id, enabled, profile')) {
        return { rows: [{ id: 'sensor-01', enabled: true, profile: 'weather' }], rowCount: 1 };
      }
      throw new Error(sql);
    },
  };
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
  assert.equal(result.stored, true);
  assert.equal(result.measurement.nodeId, 'sensor-01');
});

test('closes protected routes when Supabase is not configured', () => {
  const responses = [];
  function capture(header) {
    const response = {
      statusCode: 0,
      body: null,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(body) {
        this.body = body;
        responses.push(this);
      },
    };
    rejectWithoutAuthService({ get: () => header }, response);
    return response;
  }
  const missing = capture(undefined);
  assert.equal(missing.statusCode, 401);
  const present = capture('Bearer access-token');
  assert.equal(present.statusCode, 503);
  assert.equal(present.body.error, 'Authentication service unavailable');
});

test('refuses to build an API app without authorization middleware', () => {
  assert.throws(() => createApp({ pool: {}, mqtt: {} }), /Authorization middleware is required/);
});
