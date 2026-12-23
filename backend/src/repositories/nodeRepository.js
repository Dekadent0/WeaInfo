const NODE_COLUMNS = 'id, name, device_type, profile, last_seen, created_at, enabled, applied_interval_s, applied_sampling_mode, removed_at';

function mapNode(row) {
  return {
    id: row.id,
    name: row.name,
    deviceType: row.device_type,
    profile: row.profile,
    lastSeen: row.last_seen ? new Date(row.last_seen).toISOString() : null,
    createdAt: new Date(row.created_at).toISOString(),
    enabled: row.enabled !== false,
    appliedIntervalSec: Number.isInteger(row.applied_interval_s) ? row.applied_interval_s : null,
    appliedSamplingMode: row.applied_interval_s == null
      ? null
      : (row.applied_sampling_mode || 'fixed'),
    removed: row.removed_at != null,
  };
}

export async function listNodes(pool) {
  const result = await pool.query(
    `SELECT ${NODE_COLUMNS}
     FROM sensor_nodes
     WHERE removed_at IS NULL
     ORDER BY created_at ASC, id ASC`,
  );
  return result.rows.map(mapNode);
}

export async function listNodeIds(pool) {
  const result = await pool.query(
    `SELECT id
     FROM sensor_nodes
     WHERE removed_at IS NULL`,
  );
  return result.rows.map((row) => row.id);
}

export async function listIngestionNodes(pool) {
  const result = await pool.query(
    'SELECT id, enabled, profile, removed_at FROM sensor_nodes',
  );
  return {
    nodes: result.rows.map((row) => ({
      id: row.id,
      enabled: row.enabled !== false,
      profile: row.profile,
      removed: row.removed_at != null,
    })),
  };
}

export async function getNodeById(pool, id) {
  const result = await pool.query(
    `SELECT ${NODE_COLUMNS}
     FROM sensor_nodes
     WHERE id = $1
       AND removed_at IS NULL`,
    [id],
  );
  if (result.rowCount === 0) return null;
  return mapNode(result.rows[0]);
}

export async function getNodeRecord(pool, id) {
  const result = await pool.query(
    `SELECT ${NODE_COLUMNS}
     FROM sensor_nodes
     WHERE id = $1`,
    [id],
  );
  if (result.rowCount === 0) return null;
  return mapNode(result.rows[0]);
}

export async function insertNode(pool, { nodeId, name, deviceType, profile }) {
  const result = await pool.query(
    `INSERT INTO sensor_nodes (id, name, device_type, profile, enabled)
     VALUES ($1, $2, $3, $4, TRUE)
     RETURNING ${NODE_COLUMNS}`,
    [nodeId, name, deviceType, profile],
  );
  return mapNode(result.rows[0]);
}

export async function restoreNode(pool, { nodeId, name, deviceType }) {
  const result = await pool.query(
    `UPDATE sensor_nodes
     SET name = $2,
         device_type = $3,
         enabled = TRUE,
         removed_at = NULL
     WHERE id = $1
       AND removed_at IS NOT NULL
     RETURNING ${NODE_COLUMNS}`,
    [nodeId, name, deviceType],
  );
  if (result.rowCount === 0) return null;
  return mapNode(result.rows[0]);
}

export async function updateNodeRecord(pool, id, { name, enabled }) {
  const result = await pool.query(
    `UPDATE sensor_nodes
     SET name = $2, enabled = $3
     WHERE id = $1
       AND removed_at IS NULL
     RETURNING ${NODE_COLUMNS}`,
    [id, name, enabled],
  );
  if (result.rowCount === 0) return null;
  return mapNode(result.rows[0]);
}

export async function markNodeRemoved(pool, id, removedAt = new Date()) {
  const result = await pool.query(
    `UPDATE sensor_nodes
     SET removed_at = $2,
         enabled = FALSE
     WHERE id = $1
       AND removed_at IS NULL
     RETURNING ${NODE_COLUMNS}`,
    [id, removedAt],
  );
  if (result.rowCount === 0) return null;
  return mapNode(result.rows[0]);
}
