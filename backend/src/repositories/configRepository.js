const CONFIG_COLUMNS = `
  id, enabled, removed_at,
  desired_interval_s, applied_interval_s,
  desired_sampling_mode, applied_sampling_mode,
  config_revision, applied_revision,
  config_updated_at, config_confirmed_at,
  config_publish_failed, config_conflict
`;

function normalizeMode(value, interval) {
  if (value == null || value === '') return interval == null ? null : 'fixed';
  return value;
}

export function mapConfigRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    enabled: row.enabled !== false,
    removed: row.removed_at != null,
    desiredIntervalSec: row.desired_interval_s == null ? null : row.desired_interval_s,
    appliedIntervalSec: row.applied_interval_s == null ? null : row.applied_interval_s,
    desiredSamplingMode: normalizeMode(row.desired_sampling_mode, row.desired_interval_s),
    appliedSamplingMode: normalizeMode(row.applied_sampling_mode, row.applied_interval_s),
    desiredRevision: row.config_revision == null ? null : row.config_revision,
    appliedRevision: row.applied_revision == null ? null : row.applied_revision,
    updatedAt: row.config_updated_at ? new Date(row.config_updated_at).toISOString() : null,
    confirmedAt: row.config_confirmed_at ? new Date(row.config_confirmed_at).toISOString() : null,
    publishFailed: row.config_publish_failed === true,
    conflict: row.config_conflict === true,
  };
}

export async function getConfigRow(client, id) {
  const result = await client.query(
    `SELECT ${CONFIG_COLUMNS}
     FROM sensor_nodes
     WHERE id = $1`,
    [id],
  );
  if (result.rowCount === 0) return null;
  return mapConfigRow(result.rows[0]);
}

export async function lockConfigRow(client, id) {
  const result = await client.query(
    `SELECT ${CONFIG_COLUMNS}
     FROM sensor_nodes
     WHERE id = $1
     FOR UPDATE`,
    [id],
  );
  if (result.rowCount === 0) return null;
  return mapConfigRow(result.rows[0]);
}

export async function saveDesiredConfig(client, { nodeId, intervalSec, samplingMode, revision, updatedAt }) {
  const result = await client.query(
    `UPDATE sensor_nodes
     SET desired_interval_s = $2,
         desired_sampling_mode = $3,
         config_revision = $4,
         config_updated_at = $5,
         config_conflict = FALSE,
         config_publish_failed = FALSE
     WHERE id = $1
     RETURNING ${CONFIG_COLUMNS}`,
    [nodeId, intervalSec, samplingMode, revision, updatedAt],
  );
  return mapConfigRow(result.rows[0]);
}

export async function saveAppliedConfig(client, {
  nodeId,
  intervalSec,
  samplingMode,
  revision,
  confirmedAt,
  clearPublishFailure,
}) {
  const result = await client.query(
    `UPDATE sensor_nodes
     SET applied_interval_s = $2,
         applied_sampling_mode = $3,
         applied_revision = $4,
         config_confirmed_at = $5,
         config_conflict = FALSE,
         config_publish_failed = CASE WHEN $6 THEN FALSE ELSE config_publish_failed END
     WHERE id = $1
     RETURNING ${CONFIG_COLUMNS}`,
    [nodeId, intervalSec, samplingMode, revision, confirmedAt, clearPublishFailure],
  );
  return mapConfigRow(result.rows[0]);
}

export async function markConfigConflict(client, nodeId) {
  await client.query(
    `UPDATE sensor_nodes
     SET config_conflict = TRUE
     WHERE id = $1`,
    [nodeId],
  );
}

export async function cancelPendingConfig(client, nodeId) {
  await client.query(
    `UPDATE sensor_nodes
     SET desired_interval_s = applied_interval_s,
         desired_sampling_mode = COALESCE(applied_sampling_mode, 'fixed'),
         config_revision = applied_revision,
         config_publish_failed = FALSE,
         config_conflict = FALSE
     WHERE id = $1
       AND applied_interval_s IS NOT NULL
       AND applied_revision IS NOT NULL
       AND config_revision IS NOT NULL
       AND config_revision > applied_revision`,
    [nodeId],
  );
}

export async function listPendingConfigRows(client) {
  const result = await client.query(
    `SELECT ${CONFIG_COLUMNS}
     FROM sensor_nodes
     WHERE removed_at IS NULL
       AND enabled = TRUE
       AND desired_interval_s IS NOT NULL
       AND config_revision IS NOT NULL
       AND applied_revision IS NOT NULL
       AND config_revision > applied_revision
     ORDER BY id ASC`,
  );
  return result.rows.map(mapConfigRow);
}

export async function setPublishFailed(client, nodeId, revision, failed) {
  const result = await client.query(
    `UPDATE sensor_nodes
     SET config_publish_failed = $3
     WHERE id = $1 AND config_revision = $2`,
    [nodeId, revision, failed],
  );
  return result.rowCount > 0;
}
