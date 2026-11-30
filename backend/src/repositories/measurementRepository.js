import { withTransaction } from '../config/db.js';

export function mapMeasurement(row) {
  return {
    id: String(row.id),
    nodeId: row.node_id,
    receivedAt: new Date(row.received_at).toISOString(),
    temperature: row.temperature,
    humidity: row.humidity,
    pressure: row.pressure,
    batteryMv: row.battery_mv,
  };
}

export async function saveMeasurement(pool, measurement) {
  return withTransaction(pool, async (client) => {
    const inserted = await client.query(
      `INSERT INTO measurements (
         node_id, received_at, temperature, humidity, pressure, battery_mv
       )
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, node_id, received_at, temperature, humidity, pressure, battery_mv`,
      [
        measurement.nodeId,
        measurement.receivedAt,
        measurement.temperature,
        measurement.humidity,
        measurement.pressure,
        measurement.batteryMv,
      ],
    );

    await client.query(
      'UPDATE sensor_nodes SET last_seen = $1 WHERE id = $2',
      [measurement.receivedAt, measurement.nodeId],
    );

    return mapMeasurement(inserted.rows[0]);
  });
}

export async function findLatestMeasurement(pool, nodeId) {
  const result = await pool.query(
    `SELECT id, node_id, received_at, temperature, humidity, pressure, battery_mv
     FROM measurements
     WHERE node_id = $1
     ORDER BY received_at DESC, id DESC
     LIMIT 1`,
    [nodeId],
  );
  if (result.rowCount === 0) return null;
  return mapMeasurement(result.rows[0]);
}

export async function listMeasurements(pool, { nodeId, limit, from, to, cursor }) {
  const conditions = ['node_id = $1'];
  const params = [nodeId];

  if (from) {
    params.push(from);
    conditions.push(`received_at >= $${params.length}`);
  }
  if (to) {
    params.push(to);
    conditions.push(`received_at <= $${params.length}`);
  }
  if (cursor) {
    params.push(cursor.receivedAt);
    const receivedParam = `$${params.length}`;
    params.push(cursor.id);
    const idParam = `$${params.length}`;
    conditions.push(
      `(received_at < ${receivedParam} OR (received_at = ${receivedParam} AND id < ${idParam}::bigint))`,
    );
  }

  params.push(limit + 1);
  const sql = `
    SELECT id, node_id, received_at, temperature, humidity, pressure, battery_mv
    FROM measurements
    WHERE ${conditions.join(' AND ')}
    ORDER BY received_at DESC, id DESC
    LIMIT $${params.length}
  `;

  const result = await pool.query(sql, params);
  const hasMore = result.rows.length > limit;
  const rows = hasMore ? result.rows.slice(0, limit) : result.rows;
  return {
    measurements: rows.map(mapMeasurement),
    hasMore,
  };
}
