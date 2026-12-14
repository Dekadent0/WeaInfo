ALTER TABLE sensor_nodes
  ADD COLUMN IF NOT EXISTS desired_interval_s INTEGER,
  ADD COLUMN IF NOT EXISTS applied_interval_s INTEGER,
  ADD COLUMN IF NOT EXISTS config_revision INTEGER,
  ADD COLUMN IF NOT EXISTS applied_revision INTEGER,
  ADD COLUMN IF NOT EXISTS config_updated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS config_confirmed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS config_publish_failed BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS config_conflict BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE sensor_nodes DROP CONSTRAINT IF EXISTS sensor_nodes_desired_interval_range;
ALTER TABLE sensor_nodes ADD CONSTRAINT sensor_nodes_desired_interval_range
  CHECK (desired_interval_s IS NULL OR desired_interval_s BETWEEN 5 AND 3600);

ALTER TABLE sensor_nodes DROP CONSTRAINT IF EXISTS sensor_nodes_applied_interval_range;
ALTER TABLE sensor_nodes ADD CONSTRAINT sensor_nodes_applied_interval_range
  CHECK (applied_interval_s IS NULL OR applied_interval_s BETWEEN 5 AND 3600);

ALTER TABLE sensor_nodes DROP CONSTRAINT IF EXISTS sensor_nodes_config_revision_range;
ALTER TABLE sensor_nodes ADD CONSTRAINT sensor_nodes_config_revision_range
  CHECK (
    config_revision IS NULL
    OR (config_revision BETWEEN 1 AND 2147483647 AND desired_interval_s IS NOT NULL)
  );

ALTER TABLE sensor_nodes DROP CONSTRAINT IF EXISTS sensor_nodes_applied_revision_range;
ALTER TABLE sensor_nodes ADD CONSTRAINT sensor_nodes_applied_revision_range
  CHECK (
    applied_revision IS NULL
    OR (
      applied_revision BETWEEN 0 AND 2147483647
      AND applied_interval_s IS NOT NULL
      AND (applied_revision <> 0 OR applied_interval_s = 60)
    )
  );
