function mapNode(row) {
  return {
    id: row.id,
    name: row.name,
    deviceType: row.device_type,
    lastSeen: row.last_seen ? new Date(row.last_seen).toISOString() : null,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

export async function listNodes(pool) {
  const result = await pool.query(
    `SELECT id, name, device_type, last_seen, created_at
     FROM sensor_nodes
     ORDER BY created_at ASC, id ASC`,
  );
  return result.rows.map(mapNode);
}

export async function listNodeIds(pool) {
  const result = await pool.query('SELECT id FROM sensor_nodes');
  return result.rows.map((row) => row.id);
}

export async function getNodeById(pool, id) {
  const result = await pool.query(
    `SELECT id, name, device_type, last_seen, created_at
     FROM sensor_nodes
     WHERE id = $1`,
    [id],
  );
  if (result.rowCount === 0) return null;
  return mapNode(result.rows[0]);
}
