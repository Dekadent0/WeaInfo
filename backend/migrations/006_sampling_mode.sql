ALTER TABLE sensor_nodes
  ADD COLUMN IF NOT EXISTS desired_sampling_mode VARCHAR,
  ADD COLUMN IF NOT EXISTS applied_sampling_mode VARCHAR;

UPDATE sensor_nodes
SET desired_sampling_mode = 'fixed'
WHERE desired_interval_s IS NOT NULL
  AND desired_sampling_mode IS NULL;

UPDATE sensor_nodes
SET applied_sampling_mode = 'fixed'
WHERE applied_interval_s IS NOT NULL
  AND applied_sampling_mode IS NULL;

ALTER TABLE sensor_nodes DROP CONSTRAINT IF EXISTS sensor_nodes_desired_sampling_mode_check;
ALTER TABLE sensor_nodes ADD CONSTRAINT sensor_nodes_desired_sampling_mode_check
  CHECK (
    desired_sampling_mode IS NULL
    OR desired_sampling_mode IN ('fixed', 'adaptive_energy', 'adaptive_precision')
  );

ALTER TABLE sensor_nodes DROP CONSTRAINT IF EXISTS sensor_nodes_applied_sampling_mode_check;
ALTER TABLE sensor_nodes ADD CONSTRAINT sensor_nodes_applied_sampling_mode_check
  CHECK (
    applied_sampling_mode IS NULL
    OR applied_sampling_mode IN ('fixed', 'adaptive_energy', 'adaptive_precision')
  );
