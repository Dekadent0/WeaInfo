import { withTransaction } from '../config/db.js';
import {
  configCommandTopic,
  isConfigurableNode,
  MAX_REVISION,
  validateConfigSet,
  validateConfigState,
} from '../mqtt/configMessage.js';
import {
  presentCapabilities,
  validateReportedConfig,
  validateRequestedConfig,
} from '../mqtt/samplingCapabilities.js';
import {
  getConfigRow,
  listPendingConfigRows,
  lockConfigRow,
  markConfigConflict,
  saveAppliedConfig,
  saveDesiredConfig,
  setPublishFailed,
} from '../repositories/configRepository.js';

export async function clearRetainedConfigCommand(mqtt, nodeId) {
  if (!isConfigurableNode(nodeId) || !mqtt?.publish) return { cleared: false };
  if (mqtt.isConnected && !mqtt.isConnected()) return { cleared: false };
  try {
    await mqtt.publish(configCommandTopic(nodeId), '', { qos: 1, retain: true });
    return { cleared: true };
  } catch (err) {
    console.error(`Failed to clear retained configuration for ${nodeId}: ${err.message}`);
    return { cleared: false, reason: err.message };
  }
}

const publishQueues = new Map();

function normalizedMode(mode) {
  return mode ?? 'fixed';
}

function configsMatch(node) {
  return node.desiredRevision === node.appliedRevision
    && node.desiredIntervalSec === node.appliedIntervalSec
    && normalizedMode(node.desiredSamplingMode) === normalizedMode(node.appliedSamplingMode);
}

export function deriveConfigStatus(node) {
  if (!node || !isConfigurableNode(node.id)) return 'unsupported';
  if (node.conflict) return 'conflict';
  if (node.appliedIntervalSec == null || node.appliedRevision == null) return 'unknown';
  const pending = node.desiredRevision != null && node.desiredRevision > node.appliedRevision;
  if (node.publishFailed && pending) return 'publish_failed';
  if (pending) return 'pending';
  if (
    node.desiredRevision != null
    && node.desiredRevision === node.appliedRevision
    && !configsMatch(node)
  ) {
    return 'conflict';
  }
  return 'synchronized';
}

export function presentConfig(node) {
  const supported = Boolean(node && isConfigurableNode(node.id));
  return {
    supported,
    capabilities: supported ? presentCapabilities(node.id) : null,
    desiredIntervalSec: supported ? node.desiredIntervalSec : null,
    appliedIntervalSec: supported ? node.appliedIntervalSec : null,
    desiredSamplingMode: supported ? node.desiredSamplingMode : null,
    appliedSamplingMode: supported ? node.appliedSamplingMode : null,
    desiredRevision: supported ? node.desiredRevision : null,
    appliedRevision: supported ? node.appliedRevision : null,
    status: deriveConfigStatus(node),
    updatedAt: supported ? node.updatedAt : null,
    confirmedAt: supported ? node.confirmedAt : null,
  };
}

function failure(status, error) {
  return { ok: false, status, error };
}

function knownRevision(node) {
  return Math.max(node.desiredRevision ?? 0, node.appliedRevision ?? 0);
}

function enqueuePublish(nodeId, work) {
  const previous = publishQueues.get(nodeId) ?? Promise.resolve();
  const run = previous.then(work, work);
  const settled = run.then(() => {}, () => {});
  publishQueues.set(nodeId, settled);
  return run;
}

function sameConfig(leftInterval, leftMode, rightInterval, rightMode) {
  return leftInterval === rightInterval && normalizedMode(leftMode) === normalizedMode(rightMode);
}

export async function getNodeConfig(pool, nodeId) {
  const node = await getConfigRow(pool, nodeId);
  if (!node || node.removed) return failure(404, 'Node not found');
  return { ok: true, config: presentConfig(node) };
}

export async function ingestConfigState(pool, { topic, payload, receivedAt = new Date() }) {
  const parsed = validateConfigState({ topic, payload });
  if (!parsed.ok) return parsed;
  const { nodeId, intervalSec, samplingMode, revision } = parsed.value;
  const reported = validateReportedConfig(nodeId, { intervalSec, samplingMode, revision });
  if (!reported.ok) return reported;

  return withTransaction(pool, async (client) => {
    const node = await lockConfigRow(client, nodeId);
    if (!node) return { ok: false, reason: `Unknown node identifier "${nodeId}"` };
    if (node.removed) return { ok: false, reason: `Node "${nodeId}" has been removed` };
    if (node.appliedRevision != null && revision < node.appliedRevision) {
      return { ok: true, ignored: 'older' };
    }
    if (node.appliedRevision === revision) {
      if (sameConfig(node.appliedIntervalSec, node.appliedSamplingMode, intervalSec, samplingMode)) {
        return { ok: true, ignored: 'duplicate' };
      }
      await markConfigConflict(client, nodeId);
      return { ok: true, conflict: true };
    }
    const clearPublishFailure = node.desiredRevision === revision
      && sameConfig(node.desiredIntervalSec, node.desiredSamplingMode, intervalSec, samplingMode);
    const saved = await saveAppliedConfig(client, {
      nodeId,
      intervalSec,
      samplingMode,
      revision,
      confirmedAt: receivedAt,
      clearPublishFailure,
    });
    return { ok: true, applied: true, config: presentConfig(saved) };
  });
}

export async function ingestConfigSet(pool, { topic, payload, receivedAt = new Date() }) {
  const parsed = validateConfigSet({ topic, payload });
  if (!parsed.ok) return parsed;
  const { nodeId, intervalSec, samplingMode, revision } = parsed.value;
  const requested = validateRequestedConfig(nodeId, { intervalSec, samplingMode });
  if (!requested.ok) return { ok: false, reason: requested.error };

  return withTransaction(pool, async (client) => {
    const node = await lockConfigRow(client, nodeId);
    if (!node) return { ok: false, reason: `Unknown node identifier "${nodeId}"` };
    if (node.removed) return { ok: false, reason: `Node "${nodeId}" has been removed` };
    if (node.appliedRevision != null && revision < node.appliedRevision) {
      return { ok: true, ignored: 'older' };
    }
    if (node.appliedRevision === revision) return { ok: true, ignored: 'already-applied' };
    if (node.desiredRevision != null && revision < node.desiredRevision) {
      return { ok: true, ignored: 'older-request' };
    }
    if (node.desiredRevision === revision) {
      if (sameConfig(node.desiredIntervalSec, node.desiredSamplingMode, intervalSec, samplingMode)) {
        return { ok: true, ignored: 'duplicate' };
      }
      await markConfigConflict(client, nodeId);
      return { ok: true, conflict: true };
    }
    const saved = await saveDesiredConfig(client, {
      nodeId,
      intervalSec,
      samplingMode,
      revision,
      updatedAt: receivedAt,
    });
    return { ok: true, stored: true, config: presentConfig(saved) };
  });
}

export async function publishConfigCommand(pool, mqtt, { nodeId, intervalSec, samplingMode, revision }) {
  const current = await getConfigRow(pool, nodeId);
  if (
    !current
    || current.desiredRevision !== revision
    || current.desiredIntervalSec !== intervalSec
    || normalizedMode(current.desiredSamplingMode) !== normalizedMode(samplingMode)
  ) {
    return { skipped: true };
  }
  if (!mqtt?.isConnected?.()) {
    await setPublishFailed(pool, nodeId, revision, true);
    return { published: false };
  }
  try {
    await mqtt.publish(
      configCommandTopic(nodeId),
      JSON.stringify({ samplingIntervalSec: intervalSec, samplingMode, revision }),
      { qos: 1, retain: true },
    );
  } catch (err) {
    await setPublishFailed(pool, nodeId, revision, true);
    return { published: false, reason: err.message };
  }
  const stillCurrent = await getConfigRow(pool, nodeId);
  if (!stillCurrent || stillCurrent.desiredRevision !== revision) return { skipped: true };
  await setPublishFailed(pool, nodeId, revision, false);
  return { published: true };
}

export async function republishPendingConfigs(pool, mqtt) {
  const pending = await listPendingConfigRows(pool);
  const results = [];
  for (const node of pending) {
    if (!isConfigurableNode(node.id) || node.conflict) continue;
    const published = await enqueuePublish(node.id, () => publishConfigCommand(pool, mqtt, {
      nodeId: node.id,
      intervalSec: node.desiredIntervalSec,
      samplingMode: node.desiredSamplingMode,
      revision: node.desiredRevision,
    }));
    results.push({ nodeId: node.id, ...published });
  }
  return results;
}

export async function requestSamplingInterval(pool, mqtt, nodeId, request) {
  const intervalSec = typeof request === 'number' ? request : request?.intervalSec;
  const samplingMode = typeof request === 'number' ? 'fixed' : (request?.samplingMode ?? 'fixed');

  const decision = await withTransaction(pool, async (client) => {
    const node = await lockConfigRow(client, nodeId);
    if (!node || node.removed) return failure(404, 'Node not found');
    if (!isConfigurableNode(nodeId)) {
      return failure(409, 'Remote configuration is not supported for this node.');
    }
    const allowed = validateRequestedConfig(nodeId, { intervalSec, samplingMode });
    if (!allowed.ok) return failure(400, allowed.error);
    if (!node.enabled) return failure(409, 'This node is disabled.');
    if (node.appliedIntervalSec == null || node.appliedRevision == null) {
      return failure(409, 'The applied configuration is not known yet.');
    }

    const samePending = node.desiredRevision != null
      && node.desiredRevision > node.appliedRevision
      && sameConfig(node.desiredIntervalSec, node.desiredSamplingMode, intervalSec, samplingMode);
    if (samePending) {
      return {
        ok: true,
        action: 'republish',
        intervalSec,
        samplingMode,
        revision: node.desiredRevision,
      };
    }

    const nothingNewer = node.desiredRevision == null || node.desiredRevision <= node.appliedRevision;
    if (
      nothingNewer
      && sameConfig(node.appliedIntervalSec, node.appliedSamplingMode, intervalSec, samplingMode)
    ) {
      return { ok: true, action: 'unchanged' };
    }

    const revision = knownRevision(node) + 1;
    if (revision > MAX_REVISION) {
      return failure(409, 'The configuration revision limit has been reached.');
    }
    await saveDesiredConfig(client, {
      nodeId,
      intervalSec,
      samplingMode,
      revision,
      updatedAt: new Date(),
    });
    return { ok: true, action: 'publish', intervalSec, samplingMode, revision };
  });

  if (!decision.ok || decision.action === 'unchanged') {
    if (!decision.ok) return decision;
    const node = await getConfigRow(pool, nodeId);
    return { ok: true, config: presentConfig(node) };
  }

  await enqueuePublish(nodeId, () => publishConfigCommand(pool, mqtt, {
    nodeId,
    intervalSec: decision.intervalSec,
    samplingMode: decision.samplingMode,
    revision: decision.revision,
  }));
  const node = await getConfigRow(pool, nodeId);
  return { ok: true, config: presentConfig(node) };
}
