import { GATEWAY_NODE_ID, isNodeProfile, isRemoteNodeId } from '../mqtt/profiles.js';

function mapApplied(value) {
  if (!Array.isArray(value)) return null;
  return value.map((entry) => ({
    nodeId: entry.nodeId,
    profile: entry.profile,
  }));
}

export async function listEnabledRemoteNodes(pool) {
  const result = await pool.query(
    `SELECT id, profile
     FROM sensor_nodes
     WHERE enabled = TRUE
       AND removed_at IS NULL
       AND id <> $1
     ORDER BY id ASC`,
    [GATEWAY_NODE_ID],
  );
  return result.rows
    .filter((row) => isRemoteNodeId(row.id) && isNodeProfile(row.profile))
    .map((row) => ({
      nodeId: row.id,
      profile: row.profile,
    }));
}

export async function countEnabledRemoteNodes(pool, { excludeId } = {}) {
  const result = await pool.query(
    `SELECT COUNT(*)::int AS count
     FROM sensor_nodes
     WHERE enabled = TRUE
       AND removed_at IS NULL
       AND id <> $1
       AND ($2::varchar IS NULL OR id <> $2)`,
    [GATEWAY_NODE_ID, excludeId ?? null],
  );
  return result.rows[0].count;
}

export async function getRegistryState(pool) {
  const result = await pool.query(
    `SELECT gateway_id, applied_nodes, publish_failed, updated_at, confirmed_at
     FROM gateway_registry
     WHERE gateway_id = $1`,
    [GATEWAY_NODE_ID],
  );
  if (result.rowCount === 0) {
    return {
      gatewayId: GATEWAY_NODE_ID,
      appliedNodes: null,
      publishFailed: false,
      updatedAt: null,
      confirmedAt: null,
    };
  }
  const row = result.rows[0];
  return {
    gatewayId: row.gateway_id,
    appliedNodes: mapApplied(row.applied_nodes),
    publishFailed: row.publish_failed === true,
    updatedAt: row.updated_at,
    confirmedAt: row.confirmed_at,
  };
}

export async function saveAppliedRegistry(pool, { nodes, confirmedAt }) {
  const result = await pool.query(
    `INSERT INTO gateway_registry (gateway_id, applied_nodes, publish_failed, confirmed_at)
     VALUES ($1, $2::jsonb, FALSE, $3)
     ON CONFLICT (gateway_id) DO UPDATE
     SET applied_nodes = EXCLUDED.applied_nodes,
         publish_failed = FALSE,
         confirmed_at = EXCLUDED.confirmed_at
     RETURNING gateway_id, applied_nodes, publish_failed, updated_at, confirmed_at`,
    [GATEWAY_NODE_ID, JSON.stringify(nodes), confirmedAt],
  );
  const row = result.rows[0];
  return {
    gatewayId: row.gateway_id,
    appliedNodes: mapApplied(row.applied_nodes),
    publishFailed: row.publish_failed === true,
    updatedAt: row.updated_at,
    confirmedAt: row.confirmed_at,
  };
}

export async function markRegistryPublish(pool, { failed, updatedAt }) {
  await pool.query(
    `INSERT INTO gateway_registry (gateway_id, publish_failed, updated_at)
     VALUES ($1, $2, $3)
     ON CONFLICT (gateway_id) DO UPDATE
     SET publish_failed = EXCLUDED.publish_failed,
         updated_at = EXCLUDED.updated_at`,
    [GATEWAY_NODE_ID, failed, updatedAt],
  );
}
