ALTER TABLE sensor_nodes
  ADD COLUMN IF NOT EXISTS profile VARCHAR;

UPDATE sensor_nodes
SET profile = 'weather'
WHERE profile IS NULL;

ALTER TABLE sensor_nodes
  ALTER COLUMN profile SET DEFAULT 'weather';

ALTER TABLE sensor_nodes
  ALTER COLUMN profile SET NOT NULL;

ALTER TABLE sensor_nodes DROP CONSTRAINT IF EXISTS sensor_nodes_profile_check;
ALTER TABLE sensor_nodes ADD CONSTRAINT sensor_nodes_profile_check
  CHECK (profile IN ('weather', 'air_quality'));

UPDATE sensor_nodes
SET device_type = 'ESP32-C3'
WHERE id = 'central-01'
  AND device_type = 'ESP32-S3';

ALTER TABLE measurements
  ALTER COLUMN pressure DROP NOT NULL;

ALTER TABLE measurements
  ADD COLUMN IF NOT EXISTS co2 DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS voc_index DOUBLE PRECISION;

CREATE TABLE IF NOT EXISTS gateway_registry (
  gateway_id VARCHAR PRIMARY KEY,
  applied_nodes JSONB,
  publish_failed BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ,
  confirmed_at TIMESTAMPTZ
);

INSERT INTO gateway_registry (gateway_id)
VALUES ('central-01')
ON CONFLICT (gateway_id) DO NOTHING;
