const METRIC_COLUMNS = new Set(['temperature', 'humidity', 'pressure', 'co2', 'voc_index']);

export async function listChartNodes(pool, nodeIds) {
  const result = await pool.query(
    `SELECT id, name, applied_interval_s, applied_sampling_mode
     FROM sensor_nodes
     WHERE id = ANY($1::varchar[])
       AND removed_at IS NULL`,
    [nodeIds],
  );
  return result.rows.map((row) => ({
    id: row.id,
    name: row.name,
    appliedIntervalSec: Number.isInteger(row.applied_interval_s) ? row.applied_interval_s : null,
    appliedSamplingMode: row.applied_interval_s == null
      ? null
      : (row.applied_sampling_mode || 'fixed'),
  }));
}

export async function listChartMeasurements(pool, { nodeIds, column, from, to }) {
  if (!METRIC_COLUMNS.has(column)) {
    throw new Error('Unsupported chart metric.');
  }
  const result = await pool.query(
    `SELECT id::text AS id, node_id, received_at, ${column} AS value
     FROM measurements
     WHERE node_id = ANY($1::varchar[])
       AND received_at >= $2
       AND received_at <= $3
     ORDER BY received_at ASC, id ASC`,
    [nodeIds, from, to],
  );
  return result.rows.map((row) => ({
    id: row.id,
    nodeId: row.node_id,
    receivedAt: new Date(row.received_at).toISOString(),
    time: new Date(row.received_at).getTime(),
    value: row.value == null ? null : Number(row.value),
  }));
}
