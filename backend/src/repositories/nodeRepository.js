const NODE_COLUMNS = 'id, name, device_type, last_seen, created_at, enabled, applied_interval_s';

function mapNode(row) {
  return {
    id: row.id,
    name: row.name,
    deviceType: row.device_type,
    lastSeen: row.last_seen ? new Date(row.last_seen).toISOString() : null,
    createdAt: new Date(row.created_at).toISOString(),
    enabled: row.enabled !== false,
    appliedIntervalSec: Number.isInteger(row.applied_interval_s) ? row.applied_interval_s : null,
  };
}

export async function listNodes(pool) {
  const result = await pool.query(
    `SELECT ${NODE_COLUMNS}
     FROM sensor_nodes
     ORDER BY created_at ASC, id ASC`,
  );
  return result.rows.map(mapNode);
}

export async function listNodeIds(pool) {
  const result = await pool.query('SELECT id FROM sensor_nodes');
  return result.rows.map((row) => row.id);
}

export async function listIngestionNodes(pool) {
  const result = await pool.query('SELECT id, enabled FROM sensor_nodes');
  return {
    knownNodeIds: result.rows.map((row) => row.id),
    disabledNodeIds: result.rows
      .filter((row) => row.enabled === false)
      .map((row) => row.id),
  };
}

export async function getNodeById(pool, id) {
  const result = await pool.query(
    `SELECT ${NODE_COLUMNS}
     FROM sensor_nodes
     WHERE id = $1`,
    [id],
  );
  if (result.rowCount === 0) return null;
  return mapNode(result.rows[0]);
}

export async function insertNode(pool, { nodeId, name, deviceType }) {
  const result = await pool.query(
    `INSERT INTO sensor_nodes (id, name, device_type, enabled)
     VALUES ($1, $2, $3, TRUE)
     RETURNING ${NODE_COLUMNS}`,
    [nodeId, name, deviceType],
  );
  return mapNode(result.rows[0]);
}

export async function updateNodeRecord(pool, id, { name, enabled }) {
  const result = await pool.query(
    `UPDATE sensor_nodes
     SET name = $2, enabled = $3
     WHERE id = $1
     RETURNING ${NODE_COLUMNS}`,
    [id, name, enabled],
  );
  if (result.rowCount === 0) return null;
  return mapNode(result.rows[0]);
}
