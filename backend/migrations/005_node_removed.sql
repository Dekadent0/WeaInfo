ALTER TABLE sensor_nodes
  ADD COLUMN IF NOT EXISTS removed_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS sensor_nodes_active_idx
  ON sensor_nodes (created_at, id)
  WHERE removed_at IS NULL;
