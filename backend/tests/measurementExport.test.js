import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { MEASUREMENT_EXPORT_BATCH_SIZE } from '../src/repositories/measurementRepository.js';
import { buildExportFilename, escapeCsvField, formatCsvRow } from '../src/services/csv.js';
import { parseExportQuery } from '../src/services/exportQuery.js';

function exportRow(index, nodeId = 'sensor-01') {
  return {
    received_at_text: `2026-01-01T00:00:00.${String(index).padStart(6, '0')}Z`,
    id: String(index),
    node_id: nodeId,
    temperature: index === 1 ? '20.480' : '20.49',
    humidity: '49.62',
    pressure: '1015.08',
    co2: null,
    voc_index: null,
    battery_mv: '4170',
  };
}

function createPool({ nodes = ['central-01', 'sensor-01'], count = 2, rowsFor } = {}) {
  const queries = [];
  const pool = {
    queries,
    async query(sql, params) {
      queries.push({ sql, params });
      if (sql.includes('FROM sensor_nodes')) {
        return { rows: nodes.map((id) => ({ id })) };
      }
      if (sql.includes('COUNT(*)')) {
        return { rows: [{ count: String(count) }] };
      }
      return { rows: rowsFor(params) };
    },
  };
  return pool;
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

function request(server, path) {
  const { port } = server.address();
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (handler, value) => {
      if (settled) return;
      settled = true;
      handler(value);
    };
    const req = http.get({ hostname: '127.0.0.1', port, path }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        finish(resolve, {
          status: res.statusCode,
          headers: res.headers,
          body: Buffer.concat(chunks).toString('utf8'),
        });
      });
      res.on('error', (error) => finish(reject, error));
    });
    req.on('error', (error) => finish(reject, error));
  });
}

test('rejects an export with no nodes, a bad id, or a reversed range', () => {
  assert.equal(parseExportQuery({}).ok, false);
  assert.match(parseExportQuery({ nodes: 'sensor 01' }).error, /Invalid node identifier/);
  assert.match(parseExportQuery({ nodes: 'not a node' }).error, /Invalid node identifier/);

  const reversed = parseExportQuery({
    nodes: 'sensor-01',
    from: '2026-12-12T00:00:00.000Z',
    to: '2026-12-11T00:00:00.000Z',
  });
  assert.equal(reversed.ok, false);
  assert.match(reversed.error, /from must be earlier/);

  const invalidTime = parseExportQuery({ nodes: 'sensor-01', from: 'yesterday' });
  assert.equal(invalidTime.ok, false);
});

test('accepts one node, repeated nodes, and a comma-separated list', () => {
  const single = parseExportQuery({ nodes: 'sensor-01' });
  assert.deepEqual(single.nodeIds, ['sensor-01']);

  const repeated = parseExportQuery({ nodes: ['sensor-01', 'sensor-01', 'central-01'] });
  assert.deepEqual(repeated.nodeIds, ['sensor-01', 'central-01']);

  const csv = parseExportQuery({ nodes: 'sensor-01, central-01' });
  assert.deepEqual(csv.nodeIds, ['sensor-01', 'central-01']);
  assert.equal(csv.from, null);
  assert.equal(csv.to, null);
});

test('keeps numeric text and escapes CSV fields', () => {
  const line = formatCsvRow({
    timestamp: '2026-12-11T18:00:00.123456Z',
    nodeId: 'sensor-01',
    temperature: '20.480',
    humidity: '49.62',
    pressure: '1015.08',
    co2: null,
    vocIndex: null,
    batteryMv: '4170',
  });
  assert.equal(
    line,
    '2026-12-11T18:00:00.123456Z,sensor-01,20.480,49.62,1015.08,,,4170',
  );
  assert.equal(escapeCsvField('say "hi", then'), '"say ""hi"", then"');
});

test('names the file from the nodes and the UTC range', () => {
  const name = buildExportFilename({
    nodeIds: ['sensor-01', 'central-01'],
    from: new Date('2026-12-11T18:00:00.000Z'),
    to: new Date('2026-12-11T19:00:00.000Z'),
  });
  assert.equal(name, 'weainfo-sensor-01_central-01-20261211T180000Z-20261211T190000Z.csv');
  assert.equal(
    buildExportFilename({ nodeIds: ['sensor-01'], from: null, to: null }),
    'weainfo-sensor-01-all-times.csv',
  );
});

test('exports missing air quality metrics as empty CSV fields', () => {
  const line = formatCsvRow({
    timestamp: '2026-12-11T18:00:00.123456Z',
    nodeId: 'sensor-02',
    temperature: '21.4',
    humidity: '52.8',
    pressure: null,
    co2: '931',
    vocIndex: null,
    batteryMv: '4100',
  });
  assert.equal(
    line,
    '2026-12-11T18:00:00.123456Z,sensor-02,21.4,52.8,,931,,4100',
  );
});

test('exports one node in chronological order with full numeric text', async () => {
  const pool = createPool({
    count: 2,
    rowsFor() {
      return [exportRow(1, 'sensor-01'), exportRow(2, 'sensor-01')];
    },
  });
  const app = createApp({
    pool,
    mqtt: { connected: false },
    authorize: (_req, _res, next) => next(),
  });
  const server = await listen(app);
  try {
    const response = await request(server, '/api/measurements/export?nodes=sensor-01');
    assert.equal(response.status, 200);
    assert.match(response.headers['content-type'], /text\/csv/);
    assert.match(response.headers['content-disposition'], /attachment; filename="weainfo-sensor-01-all-times.csv"/);
    const lines = response.body.trim().split('\n');
    assert.deepEqual(lines, [
      'timestamp,node_id,temperature,humidity,pressure,co2,voc_index,battery_mv',
      '2026-01-01T00:00:00.000001Z,sensor-01,20.480,49.62,1015.08,,,4170',
      '2026-01-01T00:00:00.000002Z,sensor-01,20.49,49.62,1015.08,,,4170',
    ]);
    const dataQuery = pool.queries.find((entry) => entry.sql.includes('ORDER BY received_at ASC'));
    assert.ok(dataQuery);
    assert.match(dataQuery.sql, /ORDER BY received_at ASC, id ASC/);
    assert.doesNotMatch(dataQuery.sql, /last_seen/);
    assert.deepEqual(dataQuery.params[0], ['sensor-01']);
  } finally {
    await close(server);
  }
});

test('exports several nodes and continues past the history page size', async () => {
  assert.equal(MEASUREMENT_EXPORT_BATCH_SIZE, 500);
  const pool = createPool({
    count: 501,
    rowsFor(params) {
      const start = params.length > 3 ? 501 : 1;
      const end = params.length > 3 ? 501 : 500;
      const rows = [];
      for (let index = start; index <= end; index += 1) {
        const nodeId = index % 2 === 0 ? 'central-01' : 'sensor-01';
        rows.push(exportRow(index, nodeId));
      }
      return rows;
    },
  });
  const app = createApp({
    pool,
    mqtt: { connected: false },
    authorize: (_req, _res, next) => next(),
  });
  const server = await listen(app);
  try {
    const response = await request(
      server,
      '/api/measurements/export?nodes=sensor-01&nodes=central-01',
    );
    assert.equal(response.status, 200);
    const lines = response.body.trim().split('\n');
    assert.equal(lines.length, 502);
    assert.equal(lines[1].split(',')[1], 'sensor-01');
    assert.equal(lines[2].split(',')[1], 'central-01');
    assert.equal(lines[501].split(',')[0], '2026-01-01T00:00:00.000501Z');
    const dataQueries = pool.queries.filter((entry) => entry.sql.includes('ORDER BY received_at ASC'));
    assert.equal(dataQueries.length, 2);
    assert.deepEqual(dataQueries[0].params[0], ['sensor-01', 'central-01']);
    assert.equal(dataQueries[1].params[3], '2026-01-01T00:00:00.000500Z');
    assert.equal(dataQueries[1].params[4], '500');
    assert.match(response.headers['content-disposition'], /weainfo-sensor-01_central-01-all-times.csv/);
  } finally {
    await close(server);
  }
});

test('returns JSON and no CSV for an empty range, a bad range, or an unknown node', async () => {
  const pool = createPool({
    count: 0,
    rowsFor() {
      return [];
    },
  });
  const app = createApp({
    pool,
    mqtt: { connected: false },
    authorize: (_req, _res, next) => next(),
  });
  const server = await listen(app);
  try {
    const empty = await request(
      server,
      '/api/measurements/export?nodes=sensor-01&from=2026-01-01T00:00:00.000Z&to=2026-01-01T01:00:00.000Z',
    );
    assert.equal(empty.status, 404);
    assert.match(empty.headers['content-type'], /application\/json/);
    assert.equal(JSON.parse(empty.body).error, 'No measurements match the selected filters.');
    assert.doesNotMatch(empty.body, /timestamp,node_id/);

    const queriesBefore = pool.queries.length;
    const reversed = await request(
      server,
      '/api/measurements/export?nodes=sensor-01&from=2026-12-12T00:00:00.000Z&to=2026-12-11T00:00:00.000Z',
    );
    assert.equal(reversed.status, 400);
    assert.match(JSON.parse(reversed.body).error, /from must be earlier/);
    assert.equal(pool.queries.length, queriesBefore);

    const unknown = await request(server, '/api/measurements/export?nodes=sensor-99');
    assert.equal(unknown.status, 400);
    assert.match(JSON.parse(unknown.body).error, /Unknown node identifier "sensor-99"/);

    const invalid = await request(server, '/api/measurements/export?nodes=sensor%2001');
    assert.equal(invalid.status, 400);
    assert.match(JSON.parse(invalid.body).error, /Invalid node identifier/);
  } finally {
    await close(server);
  }
});

test('stops the response when a later export batch fails', async () => {
  const pool = createPool({
    count: 501,
    rowsFor(params) {
      if (params.length > 3) {
        throw new Error('export batch failed');
      }
      const rows = [];
      for (let index = 1; index <= MEASUREMENT_EXPORT_BATCH_SIZE; index += 1) {
        rows.push(exportRow(index));
      }
      return rows;
    },
  });
  const app = createApp({
    pool,
    mqtt: { connected: false },
    authorize: (_req, _res, next) => next(),
  });
  const server = await listen(app);
  try {
    const outcome = await request(server, '/api/measurements/export?nodes=sensor-01')
      .then((response) => response)
      .catch((error) => ({ error }));
    if (outcome.error) {
      assert.ok(outcome.error);
      return;
    }
    assert.equal(outcome.body.includes('000501'), false);
    assert.equal(outcome.body.endsWith('4170\n') && outcome.body.split('\n').length > 3, false);
  } finally {
    await close(server);
  }
});
