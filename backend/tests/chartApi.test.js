import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { parseMeasurementQuery } from '../src/services/measurementQuery.js';
import { getMeasurementChart } from '../src/services/chartService.js';

const NOW = new Date('2026-12-14T12:00:00.000Z');

function node(id, name, applied = 60) {
  return { id, name, applied_interval_s: applied };
}

function row(id, nodeId, iso, values) {
  return {
    id,
    node_id: nodeId,
    received_at: new Date(iso),
    temperature: values.temperature,
    humidity: values.humidity,
    pressure: values.pressure,
    co2: values.co2,
    voc_index: values.voc_index,
  };
}

function createPool(nodes, rows) {
  const queries = [];
  return {
    queries,
    async query(sql, params) {
      const text = String(sql);
      queries.push(text);
      if (text.includes('FROM sensor_nodes')) {
        const ids = params[0];
        const found = nodes.filter((entry) => ids.includes(entry.id));
        return { rows: found, rowCount: found.length };
      }
      if (text.includes('FROM measurements')) {
        assert.equal(/LIMIT|OFFSET|DELETE|UPDATE|INSERT/i.test(text), false);
        const column = text.includes('humidity AS value')
          ? 'humidity'
          : text.includes('pressure AS value')
            ? 'pressure'
            : text.includes('co2 AS value')
              ? 'co2'
              : text.includes('voc_index AS value')
                ? 'voc_index'
                : 'temperature';
        assert.match(text, new RegExp(`${column} AS value`));
        const [ids, from, to] = params;
        const found = rows
          .filter((entry) => ids.includes(entry.node_id)
            && entry.received_at >= from
            && entry.received_at <= to)
          .map((entry) => ({
            id: entry.id,
            node_id: entry.node_id,
            received_at: entry.received_at,
            value: entry[column],
          }));
        return { rows: found, rowCount: found.length };
      }
      throw new Error(text);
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

function request(server, path, { token } = {}) {
  const { port } = server.address();
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: '127.0.0.1',
      port,
      path,
      method: 'GET',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve({ status: res.statusCode, body: text ? JSON.parse(text) : null });
      });
    });
    req.on('error', reject);
    req.end();
  });
}

const nodes = [
  node('central-01', 'Central node', 60),
  node('sensor-01', 'Sensor node 01', 15),
  node('sensor-02', 'Outdoor sensor', null),
];

const rows = [
  row('1', 'central-01', '2026-12-14T11:00:00.000Z', { temperature: 18, humidity: 40, pressure: 1000 }),
  row('2', 'central-01', '2026-12-14T11:01:00.000Z', { temperature: 19, humidity: 41, pressure: 1001 }),
  row('3', 'sensor-01', '2026-12-14T11:30:00.000Z', { temperature: 21, humidity: 55, pressure: 1010 }),
  row('4', 'central-01', '2026-12-12T12:00:00.000Z', { temperature: 10, humidity: 30, pressure: 990 }),
  row('5', 'central-01', '2026-12-01T12:00:00.000Z', { temperature: 5, humidity: 20, pressure: 980 }),
  row('6', 'central-01', '2026-11-01T12:00:00.000Z', { temperature: 1, humidity: 10, pressure: 970 }),
];

test('history pagination defaults stay in place', () => {
  const parsed = parseMeasurementQuery({});
  assert.equal(parsed.ok, true);
  assert.equal(parsed.limit, 50);
  assert.equal(parsed.cursor, null);
});

test('rejects invalid chart parameters before querying', async () => {
  const pool = createPool(nodes, rows);
  const missing = await getMeasurementChart(pool, {}, NOW);
  assert.equal(missing.status, 400);
  const metric = await getMeasurementChart(pool, {
    nodeIds: 'central-01',
    metric: 'battery',
    range: '24h',
  }, NOW);
  assert.equal(metric.status, 400);
  const range = await getMeasurementChart(pool, {
    nodeIds: 'central-01',
    metric: 'temperature',
    range: '1y',
  }, NOW);
  assert.equal(range.status, 400);
  const hour = await getMeasurementChart(pool, {
    nodeIds: 'central-01',
    metric: 'temperature',
    range: '1h',
  }, NOW);
  assert.equal(hour.ok, true);
  assert.equal(hour.chart.range, '1h');
  assert.equal(hour.chart.from, '2026-12-14T11:00:00.000Z');
  assert.equal(hour.chart.to, '2026-12-14T12:00:00.000Z');
  assert.deepEqual(
    hour.chart.nodes[0].segments.flatMap((segment) => segment.points.map((point) => point.value)),
    [18, 19],
  );
  const identifier = await getMeasurementChart(pool, {
    nodeIds: 'bad id',
    metric: 'temperature',
    range: '24h',
  }, NOW);
  assert.equal(identifier.status, 400);
  const unknown = await getMeasurementChart(pool, {
    nodeIds: 'sensor-99',
    metric: 'temperature',
    range: '24h',
  }, NOW);
  assert.equal(unknown.status, 400);
  assert.equal(pool.queries.some((sql) => /INSERT|UPDATE|DELETE/i.test(sql)), false);
});

test('filters nodes, metrics, and rolling time windows', async () => {
  const pool = createPool(nodes, rows);
  const day = await getMeasurementChart(pool, {
    nodeIds: 'central-01,sensor-01',
    metric: 'humidity',
    range: '24h',
  }, NOW);
  assert.equal(day.ok, true);
  assert.equal(day.chart.unit, '%RH');
  assert.equal(day.chart.range, '24h');
  assert.deepEqual(day.chart.nodes.map((entry) => entry.id), ['central-01', 'sensor-01']);
  assert.deepEqual(
    day.chart.nodes[0].segments.flatMap((segment) => segment.points.map((point) => point.value)),
    [40, 41],
  );
  assert.deepEqual(
    day.chart.nodes[1].segments.flatMap((segment) => segment.points.map((point) => point.value)),
    [55],
  );
  assert.equal(day.chart.from, '2026-12-13T12:00:00.000Z');
  assert.equal(day.chart.to, '2026-12-14T12:00:00.000Z');

  const week = await getMeasurementChart(pool, {
    nodeIds: 'central-01',
    metric: 'pressure',
    range: '7d',
  }, NOW);
  assert.deepEqual(
    week.chart.nodes[0].segments.flatMap((segment) => segment.points.map((point) => point.value)),
    [990, 1000, 1001],
  );

  const month = await getMeasurementChart(pool, {
    nodeIds: 'sensor-02',
    metric: 'temperature',
    range: '30d',
  }, NOW);
  assert.equal(month.chart.nodes[0].name, 'Outdoor sensor');
  assert.deepEqual(month.chart.nodes[0].segments, []);
  assert.equal(month.chart.downsampled, false);
});

test('charts co2 and skips missing metric values instead of plotting zero', async () => {
  const mixed = [
    row('1', 'sensor-02', '2026-12-14T11:00:00.000Z', {
      temperature: 21, humidity: 50, pressure: null, co2: 931, voc_index: 120,
    }),
    row('2', 'sensor-02', '2026-12-14T11:01:00.000Z', {
      temperature: 21.2, humidity: 51, pressure: null, co2: 940, voc_index: null,
    }),
  ];
  const pool = createPool([
    ...nodes,
    node('sensor-02', 'Air node', 60),
  ], mixed);
  const co2 = await getMeasurementChart(pool, {
    nodeIds: 'sensor-02',
    metric: 'co2',
    range: '24h',
  }, NOW);
  assert.equal(co2.ok, true);
  assert.equal(co2.chart.unit, 'ppm');
  assert.deepEqual(
    co2.chart.nodes[0].segments.flatMap((segment) => segment.points.map((point) => point.value)),
    [931, 940],
  );

  const pressure = await getMeasurementChart(pool, {
    nodeIds: 'sensor-02',
    metric: 'pressure',
    range: '24h',
  }, NOW);
  assert.deepEqual(pressure.chart.nodes[0].segments, []);

  const voc = await getMeasurementChart(pool, {
    nodeIds: 'sensor-02',
    metric: 'vocIndex',
    range: '24h',
  }, NOW);
  assert.deepEqual(
    voc.chart.nodes[0].segments.flatMap((segment) => segment.points.map((point) => point.value)),
    [120],
  );
});

test('returns an empty chart for a node with no measurements in the window', async () => {
  const pool = createPool(nodes, []);
  const chart = await getMeasurementChart(pool, {
    nodeIds: 'central-01',
    metric: 'temperature',
    range: '24h',
  }, NOW);
  assert.equal(chart.ok, true);
  assert.deepEqual(chart.chart.nodes[0].segments, []);
});

test('requires an access token on the chart route', async () => {
  const recentRows = [
    row('1', 'central-01', new Date(Date.now() - 2 * 60 * 1000).toISOString(), {
      temperature: 18, humidity: 40, pressure: 1000,
    }),
    row('2', 'central-01', new Date(Date.now() - 60 * 1000).toISOString(), {
      temperature: 19, humidity: 41, pressure: 1001,
    }),
  ];
  const app = createApp({
    pool: createPool(nodes, recentRows),
    mqtt: { isConnected: () => true },
    authorize: (req, res, next) => {
      if (!req.get('authorization')) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      next();
    },
  });
  const server = await listen(app);
  try {
    const denied = await request(server, '/api/measurements/chart?nodeIds=central-01&metric=temperature&range=24h');
    assert.equal(denied.status, 401);
    const allowed = await request(
      server,
      '/api/measurements/chart?nodeIds=central-01&metric=temperature&range=24h',
      { token: 'owner' },
    );
    assert.equal(allowed.status, 200);
    assert.equal(allowed.body.metric, 'temperature');
    assert.equal(allowed.body.nodes[0].segments[0].points.length, 2);
  } finally {
    await close(server);
  }
});

test('marks a large result as downsampled without rewriting stored rows', async () => {
  const start = NOW.getTime() - 3 * 60 * 60 * 1000;
  const many = Array.from({ length: 2000 }, (_, index) => row(
    String(index + 1),
    'central-01',
    new Date(start + index * 5000).toISOString(),
    { temperature: index === 20 ? -12 : index === 1500 ? 44 : 20, humidity: 40, pressure: 1000 },
  ));
  const pool = createPool(nodes, many);
  const chart = await getMeasurementChart(pool, {
    nodeIds: 'central-01',
    metric: 'temperature',
    range: '24h',
  }, NOW);
  const points = chart.chart.nodes[0].segments.flatMap((segment) => segment.points);
  assert.equal(chart.chart.downsampled, true);
  assert.ok(points.length <= 1500);
  assert.ok(points.some((point) => point.value === -12));
  assert.ok(points.some((point) => point.value === 44));
  assert.equal(pool.queries.some((sql) => /INSERT|UPDATE|DELETE/i.test(sql)), false);
});
