import assert from 'node:assert/strict';
import test from 'node:test';
import { validateConfigSet, validateConfigState } from '../src/mqtt/configMessage.js';
import { routeMqttMessage } from '../src/mqtt/router.js';
import { parseSamplingRequest } from '../src/services/configRequest.js';
import {
  deriveConfigStatus,
  ingestConfigSet,
  ingestConfigState,
  publishConfigCommand,
  republishPendingConfigs,
  requestSamplingInterval,
} from '../src/services/configService.js';

function node(values) {
  return {
    id: values.id,
    enabled: values.enabled !== false,
    removed_at: values.removedAt ?? null,
    desired_interval_s: values.desiredIntervalSec ?? null,
    applied_interval_s: values.appliedIntervalSec ?? null,
    desired_sampling_mode: values.desiredSamplingMode ?? (values.desiredIntervalSec == null ? null : 'fixed'),
    applied_sampling_mode: values.appliedSamplingMode ?? (values.appliedIntervalSec == null ? null : 'fixed'),
    config_revision: values.desiredRevision ?? null,
    applied_revision: values.appliedRevision ?? null,
    config_updated_at: values.updatedAt ?? null,
    config_confirmed_at: values.confirmedAt ?? null,
    config_publish_failed: values.publishFailed === true,
    config_conflict: values.conflict === true,
  };
}

function createConfigPool(initial) {
  const nodes = new Map(initial.map((entry) => [entry.id, node(entry)]));
  const queries = [];
  let tail = Promise.resolve();

  function apply(sql, params = []) {
    queries.push(sql);
    if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [], rowCount: 0 };
    if (sql.includes('SELECT') && sql.includes('FROM sensor_nodes')) {
      if (!params[0]) {
        const rows = [...nodes.values()].filter((row) => (
          row.removed_at == null
          && row.enabled !== false
          && row.desired_interval_s != null
          && row.config_revision != null
          && row.applied_revision != null
          && row.config_revision > row.applied_revision
        ));
        return { rows, rowCount: rows.length };
      }
      const found = nodes.get(params[0]);
      return { rows: found ? [found] : [], rowCount: found ? 1 : 0 };
    }
    if (sql.includes('desired_interval_s = $2')) {
      const found = nodes.get(params[0]);
      found.desired_interval_s = params[1];
      found.desired_sampling_mode = params[2];
      found.config_revision = params[3];
      found.config_updated_at = params[4];
      found.config_conflict = false;
      found.config_publish_failed = false;
      return { rows: [found], rowCount: 1 };
    }
    if (sql.includes('applied_interval_s = $2')) {
      const found = nodes.get(params[0]);
      found.applied_interval_s = params[1];
      found.applied_sampling_mode = params[2];
      found.applied_revision = params[3];
      found.config_confirmed_at = params[4];
      found.config_conflict = false;
      if (params[5] === true) found.config_publish_failed = false;
      assert.equal(sql.includes('last_seen'), false);
      return { rows: [found], rowCount: 1 };
    }
    if (sql.includes('config_conflict = TRUE')) {
      nodes.get(params[0]).config_conflict = true;
      return { rows: [], rowCount: 1 };
    }
    if (sql.includes('config_publish_failed = $3')) {
      const found = nodes.get(params[0]);
      if (!found || found.config_revision !== params[1]) return { rows: [], rowCount: 0 };
      found.config_publish_failed = params[2];
      return { rows: [], rowCount: 1 };
    }
    throw new Error(sql);
  }

  return {
    nodes,
    queries,
    async query(sql, params) {
      return apply(sql, params);
    },
    async connect() {
      let release;
      const gate = new Promise((resolve) => {
        release = resolve;
      });
      const previous = tail;
      tail = previous.then(() => gate);
      await previous;
      return {
        async query(sql, params) {
          return apply(sql, params);
        },
        release() {
          release();
        },
      };
    },
  };
}

function createMqtt({ connected = true, fail = false } = {}) {
  const publishes = [];
  return {
    publishes,
    isConnected() {
      return connected;
    },
    async publish(topic, payload, options) {
      if (fail) throw new Error('publish failed');
      publishes.push({ topic, payload: JSON.parse(payload), options });
    },
  };
}

const stateTopic = 'weather/nodes/sensor-01/config/state';
const setTopic = 'weather/nodes/sensor-01/config/set';

test('rejects invalid sampling intervals and accepts the firmware range', () => {
  assert.equal(parseSamplingRequest(null).ok, false);
  assert.equal(parseSamplingRequest({ samplingIntervalSec: 4 }).ok, false);
  assert.equal(parseSamplingRequest({ samplingIntervalSec: 3601 }).ok, false);
  assert.equal(parseSamplingRequest({ samplingIntervalSec: 15.5 }).ok, false);
  assert.match(parseSamplingRequest({ samplingIntervalSec: 15, revision: 2 }).error, /revision/);
  assert.equal(parseSamplingRequest({ samplingIntervalSec: 5 }).intervalSec, 5);
  assert.equal(parseSamplingRequest({ samplingIntervalSec: 3600 }).intervalSec, 3600);
  assert.equal(parseSamplingRequest({ samplingIntervalSec: 60 }).samplingMode, 'fixed');
  assert.equal(parseSamplingRequest({ samplingIntervalSec: 60, samplingMode: 'adaptive_energy' }).samplingMode, 'adaptive_energy');
  assert.equal(parseSamplingRequest({ samplingIntervalSec: 60, samplingMode: 'adaptive_precision' }).ok, false);

  const zero = validateConfigState({
    topic: stateTopic,
    payload: { samplingIntervalSec: 15, revision: 0, status: 'applied' },
  });
  assert.equal(zero.ok, false);
  const factory = validateConfigState({
    topic: stateTopic,
    payload: { samplingIntervalSec: 60, revision: 0, status: 'applied' },
  });
  assert.equal(factory.ok, true);
  assert.equal(factory.value.samplingMode, 'fixed');
  const legacy = validateConfigState({
    topic: stateTopic,
    payload: { samplingIntervalSec: 30, revision: 4, status: 'applied' },
  });
  assert.equal(legacy.ok, true);
  assert.equal(legacy.value.samplingMode, 'fixed');
  assert.equal(validateConfigState({
    topic: stateTopic,
    payload: { samplingIntervalSec: 15, revision: 3, status: 'pending' },
  }).ok, false);
  assert.equal(validateConfigState({
    topic: stateTopic,
    payload: { samplingIntervalSec: 15, revision: 2147483648, status: 'applied' },
  }).ok, false);
  assert.equal(validateConfigSet({
    topic: setTopic,
    payload: { samplingIntervalSec: 15, revision: 0 },
  }).ok, false);
});

test('synchronizes a retained state above revision 0 and a newer retained command', async () => {
  const pool = createConfigPool([{ id: 'sensor-01', appliedIntervalSec: null, appliedRevision: null }]);
  const state = await routeMqttMessage(pool, {
    topic: stateTopic,
    payload: Buffer.from(JSON.stringify({ samplingIntervalSec: 30, revision: 4, status: 'applied' })),
    packet: { retain: true },
  });
  assert.equal(state.applied, true);
  assert.equal(pool.nodes.get('sensor-01').applied_revision, 4);
  assert.equal(pool.nodes.get('sensor-01').applied_interval_s, 30);

  const command = await ingestConfigSet(pool, {
    topic: setTopic,
    payload: { samplingIntervalSec: 15, revision: 5 },
  });
  assert.equal(command.stored, true);
  assert.equal(command.config.status, 'pending');
  assert.equal(command.config.desiredRevision, 5);
  assert.equal(command.config.appliedRevision, 4);
});

test('ignores older state, ignores duplicates, and records a same-revision conflict', async () => {
  const confirmedAt = new Date('2026-12-14T00:00:00.000Z');
  const pool = createConfigPool([{
    id: 'sensor-01',
    appliedIntervalSec: 30,
    appliedRevision: 4,
    confirmedAt,
  }]);
  const older = await ingestConfigState(pool, {
    topic: stateTopic,
    payload: { samplingIntervalSec: 60, revision: 2, status: 'applied' },
  });
  assert.equal(older.ignored, 'older');
  assert.equal(pool.nodes.get('sensor-01').applied_interval_s, 30);

  const duplicate = await ingestConfigState(pool, {
    topic: stateTopic,
    payload: { samplingIntervalSec: 30, revision: 4, status: 'applied' },
    receivedAt: new Date('2026-12-14T01:00:00.000Z'),
  });
  assert.equal(duplicate.ignored, 'duplicate');
  assert.equal(pool.nodes.get('sensor-01').config_confirmed_at, confirmedAt);

  const conflict = await ingestConfigState(pool, {
    topic: stateTopic,
    payload: { samplingIntervalSec: 15, revision: 4, status: 'applied' },
  });
  assert.equal(conflict.conflict, true);
  assert.equal(pool.nodes.get('sensor-01').applied_interval_s, 30);
  assert.equal(pool.nodes.get('sensor-01').config_conflict, true);
  assert.equal(deriveConfigStatus({
    id: 'sensor-01',
    conflict: true,
    appliedIntervalSec: 30,
    appliedRevision: 4,
  }), 'conflict');
});

test('publishes a retained command with the next revision and can retry the same one', async () => {
  const pool = createConfigPool([{
    id: 'sensor-01',
    appliedIntervalSec: 60,
    appliedRevision: 4,
  }]);
  const mqtt = createMqtt();
  const requested = await requestSamplingInterval(pool, mqtt, 'sensor-01', 15);
  assert.equal(requested.config.status, 'pending');
  assert.equal(requested.config.desiredRevision, 5);
  assert.equal(requested.config.appliedIntervalSec, 60);
  assert.equal(mqtt.publishes.length, 1);
  assert.deepEqual(mqtt.publishes[0], {
    topic: setTopic,
    payload: { samplingIntervalSec: 15, samplingMode: 'fixed', revision: 5 },
    options: { qos: 1, retain: true },
  });

  const offline = createMqtt({ connected: false });
  const failed = await requestSamplingInterval(pool, offline, 'sensor-01', 15);
  assert.equal(failed.config.status, 'publish_failed');
  assert.equal(failed.config.desiredRevision, 5);
  assert.equal(offline.publishes.length, 0);

  const retried = await requestSamplingInterval(pool, mqtt, 'sensor-01', 15);
  assert.equal(retried.config.status, 'pending');
  assert.equal(retried.config.desiredRevision, 5);
  assert.equal(mqtt.publishes.length, 2);
  assert.equal(mqtt.publishes[1].payload.revision, 5);

  const throwing = createMqtt({ fail: true });
  const broken = await requestSamplingInterval(pool, throwing, 'sensor-01', 15);
  assert.equal(broken.config.status, 'publish_failed');
  assert.equal(pool.nodes.get('sensor-01').desired_interval_s, 15);
});

test('allocates distinct revisions for concurrent requests and skips a stale publish', async () => {
  const pool = createConfigPool([{
    id: 'central-01',
    appliedIntervalSec: 60,
    appliedRevision: 4,
  }]);
  const mqtt = createMqtt();
  const [first, second] = await Promise.all([
    requestSamplingInterval(pool, mqtt, 'central-01', 15),
    requestSamplingInterval(pool, mqtt, 'central-01', 30),
  ]);
  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  const stored = pool.nodes.get('central-01');
  assert.equal(stored.config_revision, 6);
  const revisions = mqtt.publishes.map((entry) => entry.payload.revision);
  assert.deepEqual(revisions, [...revisions].sort((left, right) => left - right));
  assert.equal(new Set(revisions).size, revisions.length);
  assert.equal(revisions.at(-1), 6);
  for (const entry of mqtt.publishes) {
    assert.equal(entry.options.qos, 1);
    assert.equal(entry.options.retain, true);
  }

  const skipped = await publishConfigCommand(pool, mqtt, {
    nodeId: 'central-01',
    intervalSec: 15,
    samplingMode: 'fixed',
    revision: 5,
  });
  assert.equal(skipped.skipped, true);
  assert.equal(mqtt.publishes.at(-1).payload.revision, 6);
});

test('rejects configuration changes for disabled, unsupported, and unknown nodes', async () => {
  const pool = createConfigPool([
    { id: 'sensor-01', enabled: false, appliedIntervalSec: 60, appliedRevision: 1 },
    { id: 'sensor-02', appliedIntervalSec: 60, appliedRevision: 1 },
    { id: 'central-01', appliedIntervalSec: null, appliedRevision: null },
    { id: 'garden-01', appliedIntervalSec: 60, appliedRevision: 1 },
  ]);
  const mqtt = createMqtt();
  const disabled = await requestSamplingInterval(pool, mqtt, 'sensor-01', 15);
  assert.equal(disabled.status, 409);
  const tooFast = await requestSamplingInterval(pool, mqtt, 'sensor-02', 15);
  assert.equal(tooFast.status, 400);
  const unsupported = await requestSamplingInterval(pool, mqtt, 'garden-01', 15);
  assert.equal(unsupported.status, 409);
  const unknown = await requestSamplingInterval(pool, mqtt, 'central-01', 15);
  assert.equal(unknown.status, 409);
  const missing = await requestSamplingInterval(pool, mqtt, 'sensor-99', 15);
  assert.equal(missing.status, 404);
  assert.equal(mqtt.publishes.length, 0);

  const view = await ingestConfigState(pool, {
    topic: 'weather/nodes/sensor-02/config/state',
    payload: { samplingIntervalSec: 15, revision: 2, status: 'applied' },
  });
  assert.equal(view.ok, false);
});

test('ignores retained configuration for a removed node', async () => {
  const pool = createConfigPool([
    {
      id: 'sensor-01',
      enabled: false,
      removedAt: new Date('2026-12-22T00:00:00.000Z'),
      appliedIntervalSec: 60,
      appliedRevision: 1,
    },
  ]);
  const state = await ingestConfigState(pool, {
    topic: 'weather/nodes/sensor-01/config/state',
    payload: { samplingIntervalSec: 15, revision: 2, status: 'applied' },
  });
  assert.equal(state.ok, false);
  assert.match(state.reason, /removed/);

  const command = await ingestConfigSet(pool, {
    topic: 'weather/nodes/sensor-01/config/set',
    payload: { samplingIntervalSec: 15, revision: 2 },
  });
  assert.equal(command.ok, false);
  assert.match(command.reason, /removed/);
  assert.equal(pool.nodes.get('sensor-01').applied_interval_s, 60);
});

test('keeps telemetry ingestion separate from retained configuration messages', async () => {
  const queries = [];
  const pool = {
    async query(sql) {
      queries.push(sql);
      if (String(sql).includes('SELECT id, enabled, profile')) {
        return { rows: [{ id: 'sensor-01', enabled: true, profile: 'weather' }], rowCount: 1 };
      }
      throw new Error(sql);
    },
    async connect() {
      return {
        async query(sql) {
          queries.push(sql);
          if (String(sql).includes('INSERT INTO measurements')) {
            return {
              rows: [{
                id: '9',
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
    },
  };
  const retained = await routeMqttMessage(pool, {
    topic: 'weather/nodes/sensor-01/telemetry',
    payload: Buffer.from('{}'),
    packet: { retain: true },
  });
  assert.equal(retained.stored, false);
  assert.equal(queries.length, 0);

  const stored = await routeMqttMessage(pool, {
    topic: 'weather/nodes/sensor-01/telemetry',
    payload: Buffer.from(JSON.stringify({
      nodeId: 'sensor-01',
      temperature: 20,
      humidity: 40,
      pressure: 1000,
      batteryMv: 4000,
    })),
    packet: { retain: false },
  });
  assert.equal(stored.stored, true);
  assert.equal(queries.some((sql) => sql.includes('desired_interval_s')), false);
});

test('accepts adaptive requests for sensor-01 and rejects precision requests', async () => {
  const pool = createConfigPool([{
    id: 'sensor-01',
    appliedIntervalSec: 60,
    appliedRevision: 4,
  }]);
  const mqtt = createMqtt();
  const precision = await requestSamplingInterval(pool, mqtt, 'sensor-01', {
    intervalSec: 60,
    samplingMode: 'adaptive_precision',
  });
  assert.equal(precision.status, 400);
  assert.match(precision.error, /adaptive_precision/);

  const adaptive = await requestSamplingInterval(pool, mqtt, 'sensor-01', {
    intervalSec: 60,
    samplingMode: 'adaptive_energy',
  });
  assert.equal(adaptive.config.status, 'pending');
  assert.equal(adaptive.config.desiredSamplingMode, 'adaptive_energy');
  assert.equal(adaptive.config.desiredIntervalSec, 60);
  assert.equal(adaptive.config.appliedSamplingMode, 'fixed');
  assert.equal(adaptive.config.appliedIntervalSec, 60);
  assert.deepEqual(mqtt.publishes[0].payload, {
    samplingIntervalSec: 60,
    samplingMode: 'adaptive_energy',
    revision: 5,
  });

  const confirmed = await ingestConfigState(pool, {
    topic: stateTopic,
    payload: {
      samplingIntervalSec: 60,
      samplingMode: 'adaptive_energy',
      revision: 5,
      status: 'applied',
    },
  });
  assert.equal(confirmed.applied, true);
  assert.equal(confirmed.config.status, 'synchronized');
  assert.equal(confirmed.config.appliedSamplingMode, 'adaptive_energy');
});

test('stores a device-reported precision mode and keeps the previous fixed interval when switching modes', async () => {
  const pool = createConfigPool([{
    id: 'sensor-01',
    appliedIntervalSec: 45,
    appliedRevision: 3,
    appliedSamplingMode: 'fixed',
  }]);
  const reported = await ingestConfigState(pool, {
    topic: stateTopic,
    payload: {
      samplingIntervalSec: 45,
      samplingMode: 'adaptive_precision',
      revision: 4,
      status: 'applied',
    },
  });
  assert.equal(reported.applied, true);
  assert.equal(reported.config.appliedSamplingMode, 'adaptive_precision');
  assert.equal(reported.config.appliedIntervalSec, 45);

  const mqtt = createMqtt();
  const switched = await requestSamplingInterval(pool, mqtt, 'sensor-01', {
    intervalSec: 45,
    samplingMode: 'adaptive_energy',
  });
  assert.equal(switched.config.desiredIntervalSec, 45);
  assert.equal(switched.config.desiredSamplingMode, 'adaptive_energy');
  assert.equal(switched.config.appliedSamplingMode, 'adaptive_precision');
  assert.equal(switched.config.status, 'pending');
});

test('validates profile-specific intervals and rejects adaptive mode on fixed-only nodes', async () => {
  const pool = createConfigPool([
    { id: 'central-01', appliedIntervalSec: 60, appliedRevision: 2 },
    { id: 'sensor-02', appliedIntervalSec: 60, appliedRevision: 2 },
  ]);
  const mqtt = createMqtt();
  const centralAdaptive = await requestSamplingInterval(pool, mqtt, 'central-01', {
    intervalSec: 60,
    samplingMode: 'adaptive_energy',
  });
  assert.equal(centralAdaptive.status, 400);
  const airAdaptive = await requestSamplingInterval(pool, mqtt, 'sensor-02', {
    intervalSec: 60,
    samplingMode: 'adaptive_energy',
  });
  assert.equal(airAdaptive.status, 400);
  const airFast = await requestSamplingInterval(pool, mqtt, 'sensor-02', {
    intervalSec: 20,
    samplingMode: 'fixed',
  });
  assert.equal(airFast.status, 400);
  const airOk = await requestSamplingInterval(pool, mqtt, 'sensor-02', {
    intervalSec: 30,
    samplingMode: 'fixed',
  });
  assert.equal(airOk.ok, true);
  assert.equal(airOk.config.status, 'pending');
  assert.equal(mqtt.publishes[0].topic, 'weather/nodes/sensor-02/config/set');
});

test('allocates a revision above a newer device-reported revision', async () => {
  const pool = createConfigPool([{
    id: 'sensor-01',
    desiredIntervalSec: 60,
    desiredRevision: 2,
    appliedIntervalSec: 60,
    appliedRevision: 2,
  }]);
  const ingested = await ingestConfigState(pool, {
    topic: stateTopic,
    payload: { samplingIntervalSec: 30, revision: 10, status: 'applied' },
  });
  assert.equal(ingested.applied, true);
  assert.equal(pool.nodes.get('sensor-01').applied_revision, 10);

  const mqtt = createMqtt();
  const requested = await requestSamplingInterval(pool, mqtt, 'sensor-01', 15);
  assert.equal(requested.config.desiredRevision, 11);
  assert.equal(requested.config.appliedRevision, 10);
  assert.equal(requested.config.status, 'pending');
  assert.equal(mqtt.publishes[0].payload.revision, 11);
});

test('keeps a pending request until the device confirms the same revision, mode, and interval', async () => {
  const pool = createConfigPool([{
    id: 'sensor-01',
    appliedIntervalSec: 60,
    appliedRevision: 4,
  }]);
  const mqtt = createMqtt();
  const requested = await requestSamplingInterval(pool, mqtt, 'sensor-01', {
    intervalSec: 60,
    samplingMode: 'adaptive_energy',
  });
  assert.equal(requested.config.status, 'pending');
  assert.equal(requested.config.appliedSamplingMode, 'fixed');

  const stale = await ingestConfigState(pool, {
    topic: stateTopic,
    payload: { samplingIntervalSec: 60, revision: 4, status: 'applied' },
  });
  assert.equal(stale.ignored, 'duplicate');
  assert.equal(deriveConfigStatus({
    id: 'sensor-01',
    desiredIntervalSec: 60,
    desiredSamplingMode: 'adaptive_energy',
    desiredRevision: 5,
    appliedIntervalSec: 60,
    appliedSamplingMode: 'fixed',
    appliedRevision: 4,
  }), 'pending');

  const mismatched = await ingestConfigState(pool, {
    topic: stateTopic,
    payload: {
      samplingIntervalSec: 60,
      samplingMode: 'fixed',
      revision: 5,
      status: 'applied',
    },
  });
  assert.equal(mismatched.applied, true);
  assert.equal(mismatched.config.status, 'conflict');
});

test('does not treat MQTT publication as device confirmation', async () => {
  const pool = createConfigPool([{
    id: 'central-01',
    appliedIntervalSec: 60,
    appliedRevision: 1,
  }]);
  const mqtt = createMqtt();
  const requested = await requestSamplingInterval(pool, mqtt, 'central-01', 30);
  assert.equal(mqtt.publishes.length, 1);
  assert.equal(requested.config.status, 'pending');
  assert.equal(requested.config.appliedIntervalSec, 60);
  assert.equal(requested.config.appliedRevision, 1);
});

test('rejects retained precision commands and unsupported node configuration', async () => {
  const pool = createConfigPool([
    { id: 'sensor-01', appliedIntervalSec: 60, appliedRevision: 1 },
    { id: 'garden-01', appliedIntervalSec: 60, appliedRevision: 1 },
  ]);
  const precision = await ingestConfigSet(pool, {
    topic: setTopic,
    payload: {
      samplingIntervalSec: 60,
      samplingMode: 'adaptive_precision',
      revision: 2,
    },
  });
  assert.equal(precision.ok, false);

  const unsupported = await ingestConfigState(pool, {
    topic: 'weather/nodes/garden-01/config/state',
    payload: { samplingIntervalSec: 60, revision: 2, status: 'applied' },
  });
  assert.equal(unsupported.ok, false);
});

test('republishes pending configuration after reconnect and skips conflicts', async () => {
  const pool = createConfigPool([
    {
      id: 'sensor-01',
      appliedIntervalSec: 60,
      appliedRevision: 4,
      desiredIntervalSec: 15,
      desiredRevision: 5,
    },
    {
      id: 'central-01',
      appliedIntervalSec: 60,
      appliedRevision: 2,
      desiredIntervalSec: 30,
      desiredRevision: 3,
      conflict: true,
    },
    {
      id: 'sensor-02',
      appliedIntervalSec: 60,
      appliedRevision: 1,
      desiredIntervalSec: 60,
      desiredRevision: 1,
    },
  ]);
  const mqtt = createMqtt();
  const results = await republishPendingConfigs(pool, mqtt);
  assert.equal(results.length, 1);
  assert.equal(results[0].nodeId, 'sensor-01');
  assert.equal(results[0].published, true);
  assert.equal(mqtt.publishes.length, 1);
  assert.deepEqual(mqtt.publishes[0], {
    topic: setTopic,
    payload: { samplingIntervalSec: 15, samplingMode: 'fixed', revision: 5 },
    options: { qos: 1, retain: true },
  });
});
