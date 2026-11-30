CREATE TABLE IF NOT EXISTS sensor_nodes (
  id VARCHAR PRIMARY KEY,
  name VARCHAR NOT NULL,
  device_type VARCHAR NOT NULL,
  last_seen TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS measurements (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  node_id VARCHAR NOT NULL REFERENCES sensor_nodes (id),
  received_at TIMESTAMPTZ NOT NULL,
  temperature DOUBLE PRECISION NOT NULL,
  humidity DOUBLE PRECISION NOT NULL,
  pressure DOUBLE PRECISION NOT NULL,
  battery_mv INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS measurements_node_received_id_idx
  ON measurements (node_id, received_at DESC, id DESC);

INSERT INTO sensor_nodes (id, name, device_type)
VALUES
  ('central-01', 'Central node', 'ESP32-S3'),
  ('sensor-01', 'Sensor node 01', 'nRF52840')
ON CONFLICT (id) DO NOTHING;
