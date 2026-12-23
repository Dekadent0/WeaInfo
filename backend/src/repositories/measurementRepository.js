import { withTransaction } from '../config/db.js';

const MEASUREMENT_COLUMNS = 'id, node_id, received_at, temperature, humidity, pressure, co2, voc_index, battery_mv';

function nullableNumber(value) {
  return value == null ? null : value;
}

export function mapMeasurement(row) {
  return {
    id: String(row.id),
    nodeId: row.node_id,
    receivedAt: new Date(row.received_at).toISOString(),
    temperature: row.temperature,
    humidity: row.humidity,
    pressure: nullableNumber(row.pressure),
    co2: nullableNumber(row.co2),
    vocIndex: nullableNumber(row.voc_index),
    batteryMv: row.battery_mv,
  };
}

export async function saveMeasurement(pool, measurement) {
  return withTransaction(pool, async (client) => {
    const inserted = await client.query(
      `INSERT INTO measurements (
         node_id, received_at, temperature, humidity, pressure, co2, voc_index, battery_mv
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING ${MEASUREMENT_COLUMNS}`,
      [
        measurement.nodeId,
        measurement.receivedAt,
        measurement.temperature,
        measurement.humidity,
        measurement.pressure,
        measurement.co2,
        measurement.vocIndex,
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
    `SELECT ${MEASUREMENT_COLUMNS}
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
    SELECT ${MEASUREMENT_COLUMNS}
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

export const MEASUREMENT_EXPORT_BATCH_SIZE = 500;

function exportFilterSql(nodeIds, from, to, cursor) {
  const params = [nodeIds, from, to];
  let keyset = '';
  if (cursor) {
    params.push(cursor.receivedAt, cursor.id);
    keyset = 'AND (received_at > $4::timestamptz OR (received_at = $4::timestamptz AND id > $5::bigint))';
  }
  const sql = `
    SELECT
      to_char(received_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS received_at_text,
      id::text AS id,
      node_id,
      temperature::text AS temperature,
      humidity::text AS humidity,
      pressure::text AS pressure,
      co2::text AS co2,
      voc_index::text AS voc_index,
      battery_mv::text AS battery_mv
    FROM measurements
    WHERE node_id = ANY($1::varchar[])
      AND ($2::timestamptz IS NULL OR received_at >= $2)
      AND ($3::timestamptz IS NULL OR received_at <= $3)
      ${keyset}
    ORDER BY received_at ASC, id ASC
    LIMIT ${MEASUREMENT_EXPORT_BATCH_SIZE}
  `;
  return { sql, params };
}

export async function countMeasurements(pool, { nodeIds, from, to }) {
  const result = await pool.query(
    `SELECT COUNT(*)::text AS count
     FROM measurements
     WHERE node_id = ANY($1::varchar[])
       AND ($2::timestamptz IS NULL OR received_at >= $2)
       AND ($3::timestamptz IS NULL OR received_at <= $3)`,
    [nodeIds, from, to],
  );
  return Number(result.rows[0].count);
}

function mapExportRow(row) {
  return {
    timestamp: row.received_at_text,
    id: row.id,
    nodeId: row.node_id,
    temperature: row.temperature,
    humidity: row.humidity,
    pressure: row.pressure,
    co2: row.co2,
    vocIndex: row.voc_index,
    batteryMv: row.battery_mv,
  };
}

export async function forEachMeasurementBatch(pool, filter, onBatch) {
  let cursor = null;
  for (;;) {
    const { sql, params } = exportFilterSql(filter.nodeIds, filter.from, filter.to, cursor);
    const result = await pool.query(sql, params);
    if (result.rows.length === 0) return;
    const rows = result.rows.map(mapExportRow);
    await onBatch(rows);
    if (rows.length < MEASUREMENT_EXPORT_BATCH_SIZE) return;
    const last = rows[rows.length - 1];
    cursor = { receivedAt: last.timestamp, id: last.id };
  }
}
