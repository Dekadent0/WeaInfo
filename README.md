# WeaInfo

Local prototype for a distributed weather monitoring system. An ESP32-S3 central node and an nRF52840 sensor node publish measurements through MQTT. This application stores those measurements in PostgreSQL and shows the current reading and the full history in a web browser.

The hardware firmware, Mosquitto broker, and PostgreSQL server are already installed separately. This project contains the backend and the web interface only.

## System architecture

```text
nRF52840  --BLE-->  ESP32-S3  --Wi-Fi / MQTT-->  Mosquitto
                                                      |
                                                      v
Browser (React)  --HTTP /api-->  Node.js backend  --SQL-->  PostgreSQL
```

- The nRF52840 reads temperature and humidity from an SHT40, pressure from a BME280, and battery voltage. It sends a binary packet to the ESP32 over BLE.
- The ESP32-S3 reads its own BME280 and battery voltage, converts both its local sample and the remote packet into JSON, and publishes them to Mosquitto.
- The backend subscribes to the telemetry topic, checks each message, and stores valid samples. The reception time is assigned by the server in UTC.
- The React application talks only to the backend REST API. It does not connect to PostgreSQL or MQTT.

The backend is one Node.js process. HTTP handling, MQTT communication, validation, and database access live in separate modules.

Messages published at QoS 0 are accepted. The backend subscribes at QoS 1. Delivery is not guaranteed: a sample is stored only when the backend is connected and the database accepts the insert. The firmware does not send a unique message id yet, so the backend does not try to detect duplicate publications. The same sample published twice becomes two rows.

## Required software

- Node.js 20 or later, with npm
- PostgreSQL 13 or newer, already running locally
- Eclipse Mosquitto, already running locally
- A current desktop browser
- MQTT Explorer, for publishing test messages by hand

Default ports:

| Service | Address |
|---|---|
| Frontend dev server | http://localhost:5173 |
| Backend API | http://localhost:3000 |
| PostgreSQL | localhost:5432 |
| Mosquitto | localhost:1883 |

## Project directory structure

```text
backend/
├── src/
│   ├── config/          Environment loading and the PostgreSQL pool
│   ├── mqtt/            Broker connection, payload validation, ingestion
│   ├── controllers/     HTTP status codes and JSON responses
│   ├── services/        Query parsing, history cursors, health checks
│   ├── repositories/    Parameterized SQL
│   ├── routes/          /api routes
│   ├── app.js           Express application
│   └── server.js        Process entry point
├── migrations/          SQL schema and seed data
├── scripts/             Migration runner and MQTT test publisher
├── tests/               Payload validation tests
├── .env.example
└── package.json

frontend/
├── src/
│   ├── components/
│   ├── pages/
│   ├── services/
│   ├── hooks/
│   ├── styles/
│   ├── App.jsx
│   └── main.jsx
├── index.html
├── vite.config.js
└── package.json
```

## Backend dependency installation

From the `backend` directory:

```powershell
npm install
```

## Frontend dependency installation

From the `frontend` directory:

```powershell
npm install
```

## Environment configuration

Create `backend/.env` by copying `backend/.env.example`, then set the real database password and MQTT password. The example file lists every variable the process requires:

```env
PORT=3000

DB_HOST=localhost
DB_PORT=5432
DB_NAME=weather_iot
DB_USER=weather_app
DB_PASSWORD=replace_me

MQTT_URL=mqtt://localhost:1883
MQTT_USERNAME=weather_user
MQTT_PASSWORD=replace_me

MQTT_TOPIC=weather/nodes/+/telemetry
```

The backend reads this file on startup. A missing file, or a blank required variable, stops the process with the name of each missing variable. Passwords stay in `.env` and are not written into the source.

The application expects a PostgreSQL database named `weather_iot` and a login role named `weather_app` that can create tables in that database. The Mosquitto broker must accept `MQTT_USERNAME` and `MQTT_PASSWORD`.

If that database or role is not present yet, create them from an existing PostgreSQL administrator account before migrating:

```sql
CREATE ROLE weather_app LOGIN PASSWORD 'choose_a_password';
CREATE DATABASE weather_iot OWNER weather_app;
```

Use the same password in `DB_PASSWORD`.

## Database migration

From the `backend` directory, after `.env` is filled in:

```powershell
npm run db:migrate
```

The migration creates:

- `sensor_nodes`, with `central-01` (Central node, ESP32-S3) and `sensor-01` (Sensor node 01, nRF52840)
- `measurements`, linked to a node, with a server-side `received_at` timestamp
- a composite index on `(node_id, received_at DESC, id DESC)`

Running the migration again is safe. Applied files are recorded in `schema_migrations`, and the SQL uses `IF NOT EXISTS` and `ON CONFLICT DO NOTHING`. Existing measurements are left in place.

Additional nodes can be inserted into `sensor_nodes` later. A node that is not in that table is rejected when it publishes.

## How to start each component

Use two terminals.

Backend, from the `backend` directory:

```powershell
npm run dev
```

`npm run dev` restarts the process when backend source files change. `npm start` runs it once without the file watcher. The API listens on port 3000.

Frontend, from the `frontend` directory:

```powershell
npm run dev
```

Open http://localhost:5173. Vite proxies `/api` to http://localhost:3000.

To build the frontend and serve that build locally:

```powershell
npm run build
npm run preview
```

The preview server also proxies `/api` to the backend. Keep the backend running.

## Startup sequence

1. Start PostgreSQL.
2. Start Mosquitto.
3. Configure the backend `.env` file.
4. Run database migrations.
5. Start the backend.
6. Start the frontend.
7. Publish test measurements using MQTT Explorer.

## MQTT topics and payload format

Subscription:

```text
weather/nodes/+/telemetry
```

Current device topics:

```text
weather/nodes/central-01/telemetry
weather/nodes/sensor-01/telemetry
```

Both devices use the same JSON object:

```json
{
  "nodeId": "central-01",
  "temperature": 21.34,
  "humidity": 58.42,
  "pressure": 1015.11,
  "batteryMv": 4120
}
```

```json
{
  "nodeId": "sensor-01",
  "temperature": 20.48,
  "humidity": 49.62,
  "pressure": 1015.08,
  "batteryMv": 4170
}
```

| Field | Meaning | Accepted values |
|---|---|---|
| `nodeId` | Device id | Must equal the id in the topic and exist in `sensor_nodes` |
| `temperature` | Air temperature | Finite number, degrees Celsius |
| `humidity` | Relative humidity | Finite number from 0 to 100 |
| `pressure` | Atmospheric pressure | Finite number, hPa |
| `batteryMv` | Battery voltage | Integer millivolts |

The stored numbers are the values from the payload. The backend does not calibrate or round them. `batteryMv` must already be an integer because the column is an integer.

A message is rejected, and the process keeps running, when:

- the body is not valid JSON
- a required field is missing or has the wrong type
- a number is `NaN` or infinite
- humidity is outside 0 to 100
- the topic id and `nodeId` differ
- `nodeId` is not a known device
- the broker marks the message as retained

Retained messages are skipped because they repeat an earlier publish rather than a new sample. Leave the retain flag off when publishing.

The server sets `received_at` and the node's `last_seen` to the same UTC time inside one database transaction.

## Publish test messages with MQTT Explorer

1. Start PostgreSQL, Mosquitto, and the backend.
2. In MQTT Explorer, create a connection to host `localhost` and port `1883`.
3. Enter the Mosquitto username and password from `backend/.env`.
4. Connect.
5. Publish to `weather/nodes/central-01/telemetry`.
6. Set the payload type to JSON and paste the central-node example above.
7. Use QoS 0. Leave the message non-retained.
8. Publish again to `weather/nodes/sensor-01/telemetry` with the sensor-node example.

The backend log shows `Stored measurement ...` for each accepted sample. A rejected sample is logged with the reason and is not inserted.

These rows are normal measurements. Remove test rows before collecting real experimental data. The statement below deletes every stored reading for the two seeded nodes and clears their `last_seen` timestamps. Run it only while those rows are still test data:

```sql
DELETE FROM measurements
WHERE node_id IN ('central-01', 'sensor-01');

UPDATE sensor_nodes
SET last_seen = NULL
WHERE id IN ('central-01', 'sensor-01');
```

## MQTT test publisher

The included publisher sends one sample for each node and then exits. It uses the same `.env` broker address and credentials as the backend. From the `backend` directory:

```powershell
npm run mqtt:test
```

It does not run as part of `npm start` or `npm test`. Each published sample is stored in PostgreSQL. Remove those rows, with the SQL above, before real data collection.

Payload rules can be checked without a broker:

```powershell
npm test
```

## Example REST API requests

In PowerShell, call `curl.exe` so the request is not intercepted by `Invoke-WebRequest`.

```powershell
curl.exe http://localhost:3000/api/health
curl.exe http://localhost:3000/api/nodes
curl.exe http://localhost:3000/api/nodes/central-01
curl.exe http://localhost:3000/api/nodes/central-01/latest
curl.exe "http://localhost:3000/api/nodes/central-01/measurements?limit=50"
curl.exe "http://localhost:3000/api/nodes/sensor-01/measurements?limit=50&from=2026-11-29T00:00:00.000Z&to=2026-11-29T23:59:59.000Z"
```

Health:

```json
{
  "status": "ok",
  "backend": "ok",
  "database": "ok",
  "mqtt": "connected"
}
```

`status` is `degraded` when PostgreSQL is reachable and the MQTT client is disconnected. The HTTP status stays 200, and the API continues to serve stored data. `status` is `error` with HTTP 503 when the database cannot be reached.

A node:

```json
{
  "id": "central-01",
  "name": "Central node",
  "deviceType": "ESP32-S3",
  "lastSeen": "2026-11-29T03:28:00.000Z",
  "createdAt": "2026-11-29T03:00:00.000Z"
}
```

A measurement:

```json
{
  "id": "125",
  "nodeId": "sensor-01",
  "receivedAt": "2026-11-29T03:28:00.000Z",
  "temperature": 20.48,
  "humidity": 49.62,
  "pressure": 1015.08,
  "batteryMv": 4170
}
```

`GET /api/nodes/:id/latest` returns `204 No Content` when that node exists and has never reported. An unknown node id returns `404` with `{ "error": "Node not found" }`.

History:

```json
{
  "measurements": [],
  "nextCursor": null
}
```

`GET /api/nodes/:id/measurements` accepts:

| Query | Behavior |
|---|---|
| `limit` | Page size. Default 50. An integer from 1 to 500. |
| `cursor` | Opaque cursor returned as `nextCursor`. Returns rows older than that position. |
| `from` | Inclusive ISO-8601 lower bound on `receivedAt`. |
| `to` | Inclusive ISO-8601 upper bound on `receivedAt`. |

Rows are ordered by `receivedAt` descending, then `id` descending. The cursor carries both values, so rows that share a timestamp stay in a stable order. Invalid limits, timestamps, or cursors return `400`.

An unknown URL returns `404`. Database connection failures on the data endpoints return `503`.

## Dashboard

`/` is the operating view.

- The header title is **WeaInfo**. **Reading history** stays in the upper-right corner and opens `/history`.
- Every node returned by `GET /api/nodes` is shown at the same time. The current order is Central node (ESP32-S3), then Sensor node 01 (nRF52840). Further nodes appear after those two.
- Each node has its own section: name, device type, online/offline status, latest reception time, and four cards for temperature (°C), humidity (%RH), pressure (hPa), and battery voltage (V). Voltage is `batteryMv / 1000`. Battery percentage is not calculated.
- On a wide screen the four cards sit in one row. On a narrow screen they wrap.
- Displayed numbers use two decimal places. The database values are unchanged.
- A node is online when its latest sample was received within the previous 180 seconds.
- A node that has never transmitted shows **No data**. The page does not invent readings.
- Loading, empty, stale, and error states are separate for each node. One node failing to refresh leaves the other nodes on screen.
- The temperature chart draws one line per node that has readings, using that node's latest 50 samples and its own reception times. Samples are not filled in where a node did not report.
- The page requests fresh data for every node every five seconds. A failed refresh keeps that node's last result and marks it **Stale**.

## Reading history

`/history` is the debugging view.

- **Back to dashboard** returns to `/`.
- Each node from the API gets its own column. On a wide screen the columns sit side by side at equal width. On a narrow screen they stack.
- A column lists only that node's measurements, newest first. Each entry shows the local date and time as `DD.MM.YYYY HH:mm:ss`, plus temperature, humidity, pressure, and battery voltage.
- Timestamps are stored in UTC and rendered in the browser's timezone.
- The first load fetches the latest 50 rows. **Load older readings** fetches the next older page for that column only. Repeating it walks the full history.
- Every five seconds the page fetches the latest page again and merges rows by database id. Older pages already on screen stay there, and the same row is not listed twice.
- If the list is scrolled away from the top, incoming rows are inserted above the viewport and the scroll position stays on the readings being inspected.
- Loading, empty, and error states are separate for each column.

## Common troubleshooting

**The backend exits immediately and names missing variables.**  
Create `backend/.env` from `.env.example` and set `DB_PASSWORD` and `MQTT_PASSWORD`.

**`password authentication failed for user "weather_app"`.**  
The password in `.env` does not match the PostgreSQL role. The database name must be `weather_iot`.

**`database "weather_iot" does not exist`.**  
Create the role and database with the SQL in the environment section, then run `npm run db:migrate`.

**`relation "sensor_nodes" does not exist`.**  
The backend is connected to the database, and the migration has not been applied. Run `npm run db:migrate`.

**`ECONNREFUSED` on port 5432 or 1883.**  
PostgreSQL or Mosquitto is not running. Start that service, then start the backend again. An MQTT connection failure is logged and retried. The REST API keeps listening.

**MQTT Explorer connects, but nothing is stored.**  
Check the topic spelling, that `nodeId` matches the topic, and that retain is off. The backend log line `Rejected telemetry` includes the reason. Unknown devices need a row in `sensor_nodes` before their messages are accepted.

**The dashboard says it cannot reach the backend.**  
Start the backend on port 3000, and open the UI through `npm run dev` or `npm run preview` so `/api` is proxied.

**`Port 3000 is already in use` or Vite refuses port 5173.**  
Stop the other process using that port, or set `PORT` in `.env` for the backend. The frontend dev server is fixed at 5173 so the documented address stays stable.

**A test sample is mixed with experimental data.**  
Delete the test rows with the SQL in the MQTT Explorer section before the experiment starts. That statement removes all measurements for `central-01` and `sensor-01`.

## Later work

This prototype is the storage and display base for later thesis work. Adaptive sampling, adaptive transmission intervals, extra sensors, battery percentage, sequence numbers, gateway buffering, device timestamps, CSV export, energy experiments, and live browser updates are not part of this version.
