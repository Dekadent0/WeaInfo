# WeaInfo

Local prototype for a distributed weather monitoring system. An ESP32-S3 central node and an nRF52840 sensor node publish measurements through MQTT. This application stores those measurements in PostgreSQL and shows the current reading and the full history in a web browser.

The hardware firmware, Mosquitto broker, and PostgreSQL server are already installed separately. This project contains the backend and the web interface only.

Production deployment on Ubuntu with Nginx, HTTPS, and MQTT TLS is described in [DEPLOYMENT.md](DEPLOYMENT.md). The steps below are the local development workflow.

## System architecture

```text
nRF52840  --BLE-->  ESP32-S3  --Wi-Fi / MQTT-->  Mosquitto
                                                      |
                                                      v
Browser (React)  --HTTP /api + bearer token-->  Node.js backend  --SQL-->  PostgreSQL
Browser            --Google sign-in-->  Supabase Auth
Backend            --token check-->      Supabase Auth
```

- The nRF52840 reads temperature and humidity from an SHT40, pressure from a BME280, and battery voltage. It sends a binary packet to the ESP32 over BLE.
- The ESP32-S3 reads its own BME280 and battery voltage, converts both its local sample and the remote packet into JSON, and publishes them to Mosquitto.
- The backend subscribes to the telemetry topic, checks each message, and stores valid samples. The reception time is assigned by the server in UTC.
- The React application talks to the backend REST API and to Supabase Auth. It does not connect to PostgreSQL or MQTT. Supabase is used for Google sign-in only. Measurements stay in the local database.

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
HOST=127.0.0.1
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
MQTT_CA_PATH=

SUPABASE_URL=
SUPABASE_PUBLISHABLE_KEY=
AUTHORIZED_USER_ID=
```

Create `frontend/.env` from `frontend/.env.example`:

```env
VITE_SUPABASE_URL=
VITE_SUPABASE_PUBLISHABLE_KEY=
```

The backend reads its file on startup. A missing file, or a blank database or MQTT variable, stops the process with the name of each missing variable. Passwords, the Supabase URL, and the publishable key stay in the env files and are not written into the source. Do not put a Supabase secret key, service-role key, or Google client secret in either file.

If `SUPABASE_URL` or `SUPABASE_PUBLISHABLE_KEY` is blank, the process still starts and keeps storing MQTT measurements. Data routes answer 503 until both values are set.

`AUTHORIZED_USER_ID` may be left empty until the owner signs in once. Protected data stays closed until that value is a user UUID. An invalid value also denies every account. It does not grant access to the first Google account that signs in.

The application expects a PostgreSQL database named `weather_iot` and a login role named `weather_app` that can create tables in that database. The Mosquitto broker must accept `MQTT_USERNAME` and `MQTT_PASSWORD`.

If that database or role is not present yet, create them from an existing PostgreSQL administrator account before migrating:

```sql
CREATE ROLE weather_app LOGIN PASSWORD 'choose_a_password';
CREATE DATABASE weather_iot OWNER weather_app;
```

Use the same password in `DB_PASSWORD`.

## Google sign-in

Supabase Auth is the only login. The Google provider is configured in the Supabase project, not in this repository.

1. In Supabase, open Authentication, then URL configuration. Allow the frontend origin as a redirect URL. For this machine that is `http://localhost:5173`. A later hosted origin must be added the same way.
2. Copy the project URL into `SUPABASE_URL` and `VITE_SUPABASE_URL`.
3. Copy the publishable key into `SUPABASE_PUBLISHABLE_KEY` and `VITE_SUPABASE_PUBLISHABLE_KEY`. Leave `AUTHORIZED_USER_ID` empty for the first start.
4. Start the backend and the frontend. Open http://localhost:5173. The app shows **Continue with Google** and does not show readings yet.
5. Sign in. Supabase returns the browser to the same origin and the SDK restores the session before any protected page renders. The backend still answers data requests with **403** until the owner id is set, and the page shows **Access denied** with that account's user id.
6. Copy the same UUID from Supabase: Authentication, then Users. Set `AUTHORIZED_USER_ID` in `backend/.env` and restart the backend.
7. Sign in again with that Google account. The dashboard loads. A different Google account can sign in, then sees **Access denied** and can log out. Logging out clears the session and returns to the login page.

The browser sends `Authorization: Bearer` with the current Supabase access token. The SDK refreshes that token. The backend calls `supabase.auth.getUser` and compares the verified user id with `AUTHORIZED_USER_ID`. It does not trust a user id or email sent by the browser. A missing, invalid, or expired token is **401**. A valid token for anyone else, or a missing owner id, is **403**. If the Supabase URL or publishable key is missing, or Supabase cannot be reached, protected routes return **503**.

MQTT ingestion does not use this login. The broker can keep storing measurements while nobody is signed in to the website.

`GET /` stays public and only names the backend. `GET /api/health`, node routes, measurement history, CSV export, and node registration all require the owner token. Health still reports database and MQTT status, so it is not public.

## Database migration

From the `backend` directory, after `.env` is filled in:

```powershell
npm run db:migrate
```

The migration creates:

- `sensor_nodes`, with `central-01` (Central node, ESP32-S3) and `sensor-01` (Sensor node 01, nRF52840)
- `measurements`, linked to a node, with a server-side `received_at` timestamp
- a composite index on `(node_id, received_at DESC, id DESC)`

`002_node_enabled.sql` adds `sensor_nodes.enabled BOOLEAN NOT NULL DEFAULT TRUE`. Existing rows stay enabled. The migration does not change node identifiers or measurement rows.

Running the migration again is safe. Applied files are recorded in `schema_migrations`, and the SQL uses `IF NOT EXISTS` and `ON CONFLICT DO NOTHING`. Existing measurements are left in place.

A node that is not in `sensor_nodes` is rejected when it publishes. Publishing a new identifier does not create a node. Register it from the Nodes page, or insert the row, before it can store measurements. A node with `enabled = false` is also rejected, and its older measurements stay in the table.

## How to start each component

Use two terminals.

Backend, from the `backend` directory:

```powershell
npm run dev
```

`npm run dev` restarts the process when backend source files change. `npm start` runs it once without the file watcher. The API listens on `127.0.0.1` and port 3000 unless `HOST` or `PORT` is set.

Frontend, from the `frontend` directory:

```powershell
npm run dev
```

Open http://localhost:5173. Vite proxies `/api` to http://127.0.0.1:3000.

To build the frontend and serve that build locally:

```powershell
npm run build
npm run preview
```

The preview server also proxies `/api` to the backend. Keep the backend running.

## Startup sequence

1. Start PostgreSQL.
2. Start Mosquitto.
3. Configure `backend/.env` and `frontend/.env`, including the Supabase URL and publishable key.
4. Run database migrations.
5. Start the backend.
6. Start the frontend and sign in with Google.
7. Publish test measurements using MQTT Explorer. The broker path does not require the browser session.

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
curl.exe http://localhost:3000/
curl.exe http://localhost:3000/api/health -H "Authorization: Bearer ACCESS_TOKEN"
curl.exe http://localhost:3000/api/nodes -H "Authorization: Bearer ACCESS_TOKEN"
curl.exe http://localhost:3000/api/nodes/central-01 -H "Authorization: Bearer ACCESS_TOKEN"
curl.exe -X POST http://localhost:3000/api/nodes -H "Authorization: Bearer ACCESS_TOKEN" -H "Content-Type: application/json" -d '{"nodeId":"sensor-02","name":"Bedroom","deviceType":"nRF52840"}'
curl.exe -X PATCH http://localhost:3000/api/nodes/central-01 -H "Authorization: Bearer ACCESS_TOKEN" -H "Content-Type: application/json" -d '{"name":"Living room"}'
curl.exe -X PATCH http://localhost:3000/api/nodes/sensor-02 -H "Authorization: Bearer ACCESS_TOKEN" -H "Content-Type: application/json" -d '{"enabled":false}'
curl.exe http://localhost:3000/api/nodes/central-01/latest -H "Authorization: Bearer ACCESS_TOKEN"
curl.exe "http://localhost:3000/api/nodes/central-01/measurements?limit=50" -H "Authorization: Bearer ACCESS_TOKEN"
curl.exe "http://localhost:3000/api/nodes/sensor-01/measurements?limit=50&from=2026-11-29T00:00:00.000Z&to=2026-11-29T23:59:59.000Z" -H "Authorization: Bearer ACCESS_TOKEN"
curl.exe -o readings.csv "http://localhost:3000/api/measurements/export?nodes=sensor-01&nodes=central-01&from=2026-11-29T00:00:00.000Z&to=2026-11-29T23:59:59.000Z" -H "Authorization: Bearer ACCESS_TOKEN"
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
  "createdAt": "2026-11-29T03:00:00.000Z",
  "enabled": true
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

### Chart data

`GET /api/measurements/chart` returns measurements for the dashboard and node charts. It does not change the history route, its page size, or CSV export.

```text
GET /api/measurements/chart?nodeIds=central-01,sensor-01&metric=temperature&range=24h
```

| Query | Behavior |
|---|---|
| `nodeIds` | Registered node ids, comma-separated or repeated. Disabled nodes are allowed. At least one id is required. |
| `metric` | `temperature`, `humidity`, or `pressure`. The column is chosen from that list. |
| `range` | `24h`, `7d`, or `30d`. A rolling window ending at the server's current UTC time. |

A valid query with no rows returns `200` and empty `segments`. It does not return the history route's `404`. Unknown ids, a bad metric, or a bad range return `400`. The route uses the same owner token as the other data routes.

```json
{
  "metric": "temperature",
  "unit": "°C",
  "range": "24h",
  "from": "2026-12-13T12:00:00.000Z",
  "to": "2026-12-14T12:00:00.000Z",
  "downsampled": false,
  "nodes": [
    {
      "id": "central-01",
      "name": "Central node",
      "appliedIntervalSec": 60,
      "downsampled": false,
      "segments": [
        {
          "points": [
            { "id": "125", "receivedAt": "2026-12-14T11:00:00.000Z", "value": 20.48 }
          ]
        }
      ]
    }
  ]
}
```

Points inside one segment are consecutive readings. A new segment starts where the gap check estimates a hole. Each node is checked on its own, so two nodes that report at different times do not open a gap in each other's line. The response stays in time order. Values are the stored numbers. Nothing is interpolated, and missing samples are not written as zero.

The gap check is an estimate. Around each step it looks at up to eight neighboring intervals on the left and on the right, ignores intervals that are more than three times the local median, and needs at least two remaining intervals before it trusts that side. The step is a gap when it is longer than three times the larger of those two estimates. If a side does not have that pair of intervals, the fallback is the node's confirmed sampling interval, or 60 seconds when that interval is not known. A run of samples at a new interval therefore stays one line. One long hole between regular samples starts a new segment. A single reading with a long quiet period on both sides stays its own segment and is drawn as a point.

When a node has 1500 or fewer measurements in the window, those rows are returned unchanged. Above that, the server finds the segments first and then reduces each segment to about 1500 points in total. Each reduced segment keeps its lowest value, its highest value, and its ends, then fills the rest from time buckets. Segments are not joined to meet the limit. If the window is so fragmented that there are more segments than 1500, the drawing keeps a spread of those segments and leaves the others out of the response. `downsampled` is then `true`. The stored rows are not updated, deleted, or aggregated. CSV export still streams every matching row.

The chart query uses the existing `measurements (node_id, received_at, id)` index. It does not add a table or a column.

### CSV export

`GET /api/measurements/export` streams every stored measurement that matches the query. It does not use the history page size, so a file can contain more than 500 rows. The response is read-only and does not change stored measurements.

| Query | Behavior |
|---|---|
| `nodes` | One or more registered node ids. Repeat the parameter (`nodes=sensor-01&nodes=central-01`) or send a comma-separated list. At least one id is required. |
| `from` | Optional inclusive ISO-8601 lower bound on the server reception time. |
| `to` | Optional inclusive ISO-8601 upper bound on the server reception time. |

Unknown or malformed node ids, and a `from` later than `to`, return `400` with a JSON error. A valid query that matches nothing returns `404` with a JSON error and no file. Database connection failures return `503`.

A successful response uses `Content-Type: text/csv; charset=utf-8` and `Content-Disposition: attachment`. The filename includes the selected node ids and the UTC range, for example `weainfo-sensor-01-20261129T000000Z-20261129T235959Z.csv`. With no time bounds the range portion is `all-times`.

The file is UTF-8, comma-separated, and has this header:

```text
timestamp,node_id,temperature,humidity,pressure,battery_mv
2026-12-11T18:00:00.123456Z,sensor-01,20.48,49.62,1015.08,4170
```

- `timestamp` is the server reception time in UTC, with the microseconds stored in PostgreSQL. It is not the moment the sensor acquired the sample. The devices do not send an acquisition time.
- `node_id` is the device identifier, such as `sensor-01`.
- `temperature` is degrees Celsius, `humidity` is relative humidity percent, `pressure` is hPa, and `battery_mv` is integer millivolts. Units are not written inside the cells.
- Values are the stored numbers, with a decimal point. They are not averaged, interpolated, or rounded by the export.
- Rows are sorted from oldest to newest by reception time, then by measurement id.
- Fields that contain a comma, quote, or line break are quoted. A quote inside a field is doubled.

An export includes historical rows for a node that is currently offline. Online status is not part of the query.

An unknown URL returns `404`. Database connection failures on the data endpoints return `503`.

## Interface

The browser UI is a light environmental-monitoring layout shared by every signed-in page: header, left navigation, main content, and footer. `/login` is a separate page with **Continue with Google**. Dashboard, Reading history, and Nodes are the working pages. Settings and About open a short notice that the section is not available yet. The header notification and help controls are placeholders. The account control shows the Google display name, email, and profile picture when Supabase provides them, plus **Log out**.

On a narrow screen the sidebar collapses behind a menu button. The footer shows the WeaInfo name, the version from `frontend/package.json`, and placeholder links. It does not show system status.

Icons come from `lucide-react`. The rest of the interface is React, Vite, Recharts, and plain CSS.

## Date and time

Every user-facing timestamp uses the same explicit format. It does not follow the operating-system locale.

| Kind | Format | Example |
|---|---|---|
| Date | `DD.MM.YYYY` | `10.12.2026` |
| Time | `HH:mm:ss`, 24-hour | `20:12:28` |
| Date and time | `DD.MM.YYYY HH:mm:ss` | `10.12.2026 20:12:28` |

The formatter is `Intl.DateTimeFormat` with locale `en-GB`, `hourCycle: 'h23'`, and `hour12: false`. The displayed separators are always a dot for the date and a colon for the time, so a browser set to month/day/year still shows day, month, year. The interface language stays English.

The From and To fields are text inputs plus a calendar. The week starts on Monday. Hours run from 00 to 23, and minutes and seconds run from 00 to 59. A value can be typed as `DD.MM.YYYY HH:mm:ss`.

Timestamps are stored and returned by the API in UTC. The page shows them in the browser's local timezone. A selected From or To value is a local wall-clock time. The page converts it once, with `Date`, to an ISO-8601 UTC timestamp before the request. The same local range therefore selects the same measurements after the visual format change. CSV timestamps stay in UTC and are not reformatted.

Example with a UTC+02:00 offset:

- On screen: `10.12.2026 20:12:28`
- API query and CSV cell for that instant: `2026-12-10T18:12:28.000Z`

A start later than the end is rejected. A local time that does not exist, such as a daylight-saving gap, is rejected. Empty From and To fields mean the range is unbounded.

## Dashboard

`/` is the operating view, titled **Environmental Monitoring**.

- Every node returned by `GET /api/nodes` is shown at the same time. The current order is Central node (ESP32-S3), then Sensor node 01 (nRF52840). Further nodes appear after those two.
- Each node card shows the display name, device type, a status badge with an icon and a word, the latest reception time, and tiles for temperature (°C), humidity (%RH), pressure (hPa), and battery voltage (V). Voltage is `batteryMv / 1000`. Battery percentage is not calculated.
- On a wide screen the two node cards sit side by side, and the four measurement tiles sit in one row. On a narrow screen the cards and tiles wrap.
- Displayed numbers use two decimal places. The database values are unchanged.
- A node is **Online** when it is enabled and its latest sample was received within `max(180, 3 × applied sampling interval)` seconds. Until the device has reported an applied interval, the threshold stays 180 seconds. Otherwise an enabled node with a stored sample is **Offline**. A disabled node is **Disabled**. A node with no stored sample is **No data**. The requested interval is not used for this check.
- A node that has never transmitted shows **No data** on the measurement tiles. The page does not invent readings.
- Loading, empty, stale, and error states are separate for each node. One node failing to refresh leaves the other nodes on screen.
- The measurement chart is the shared chart described below. Node colour stays with the node when the selection changes. The Central node line is `#087F6B` and the Sensor node 01 line is `#1769C2`. Further nodes use the next colours in that list.
- Node cards request the latest reading every five seconds. A failed refresh keeps that node's last result and marks it **Stale**. The chart refreshes on its own schedule and does not reload a 30-day series every five seconds.

## Measurement charts

The dashboard chart and the chart on a node page use the same component and `GET /api/measurements/chart`.

- **Temperature**, **Humidity**, and **Pressure** are all active. The title, the description, the vertical axis, and the tooltip follow the selected measurement. The vertical scale fits the values on screen, with a small margin. It is not pinned to zero.
- **24 hours** is the default. **7 days** and **30 days** are rolling windows ending at the current time, not at the latest stored sample. The axis always covers the whole window, including quiet stretches. Times are UTC in the API and local on screen. A 24-hour axis shows hours and minutes, and adds the date at midnight. A 7-day or 30-day axis shows the day and month, and the year on 1 January. The tooltip shows the full local date and time, the node name, the value, and the unit.
- The dashboard legend under the chart lists every registered node. A click shows or hides that node. Enabled nodes start selected. A hidden name is faded and crossed out, including a disabled node. **Select all** sits with the legend and selects every registered node. Hiding every node shows an empty state. The node page charts only that node and does not show this control.
- A gap is a break in that node's line, drawn with `connectNulls={false}`. The time axis is not squeezed to hide the quiet period. A reading that stands alone is still shown as a point. No artificial samples are added.
- The chart says when the server has reduced the number of points. That note applies only to the drawing. History tables and CSV export still use the stored rows.
- The 24-hour chart reloads about every 15 seconds. The 7-day and 30-day charts reload about every 60 seconds. Changing the nodes, the period, or the measurement reloads immediately and drops a response that belongs to the previous choice. The previous lines stay up until the new response arrives.

`backend/tests/chartSeries.test.js` covers gaps, interval changes, and downsampling. `backend/tests/chartApi.test.js` covers the query, the empty window, and authentication. `frontend/src/services/chartView.test.js` covers the axis labels, the refresh intervals, and the breaks between segments.

## Reading history

`/history` lists stored readings and exports them.

- **Filter readings** contains From, To, a node selector, **Export CSV**, **Apply filters**, and **Reset**. Every registered node starts selected.
- **Apply filters** limits the tables to that local time range and those nodes. **Reset** clears the range, selects every node again, and restores the unfiltered history.
- The page checks that the start is not later than the end before it applies a filter or starts an export. Empty date fields mean no time bound.
- Each node in the applied selection gets its own card. On a wide screen the cards sit side by side. On a narrow screen they stack.
- A card shows that node's measurements in a table, newest first: timestamp, temperature, humidity, pressure, and battery. The timestamp is the local `DD.MM.YYYY HH:mm:ss`. The table header stays visible while the body scrolls.
- The card states how many readings are loaded. It does not invent a total count.
- The first load fetches the latest 50 rows for the applied range. Changing the applied range starts pagination over. **Load older readings** fetches the next older page for that card only, still inside the applied range.
- Every five seconds the page fetches the latest page again, using the applied range, and merges rows by database id. Older pages already on screen stay there, and the same row is not listed twice.
- If the table is scrolled away from the top, incoming rows are inserted above the viewport and the scroll position stays on the readings being inspected.
- Loading, empty, and error states are separate for each card. The online badge uses the node's latest reception time and the same applied-interval threshold as the dashboard.
- **Export CSV** is the primary action. It downloads every stored measurement matching the current From, To, and Nodes controls, including readings that are not loaded in the tables. If those controls have changed since the last **Apply filters**, the page says so. The button stays disabled and shows **Exporting…** until the file is ready. An empty match, a rejected range, a server error, or a network failure is shown on the page and does not save a partial file.
- The CSV timestamp is the server reception time in UTC. The filter card states that this is not the sensor's acquisition time. The columns remain `timestamp,node_id,temperature,humidity,pressure,battery_mv`. Renaming a node does not change `node_id`.

## Nodes

`/nodes` lists every registered node. Each card shows the display name, permanent identifier, device type, status, and last measurement time. **Open** goes to `/nodes/:nodeId`. **Rename** changes only the display name. **Disable** stops new measurements from being stored and leaves existing rows in place. **Enable** accepts measurements again.

**Add Node** opens a dialog. On `localhost` or HTTPS the dialog can scan a QR code with the device camera. The camera is released when a code is accepted, when **Stop camera** is used, when the dialog closes, or when the page is left. If the page is not a secure context, or the camera is denied, the same dialog still accepts the identifier, device type, and display name by hand.

A registration QR code is JSON:

```json
{
  "type": "weainfo-node",
  "nodeId": "sensor-02",
  "deviceType": "nRF52840"
}
```

The code is an identifier, not a credential. After a valid scan, the dialog shows the identifier and device type and asks for a display name such as Living room, Bedroom, Outdoor sensor, Garage, or Central hub. Confirming it sends `POST /api/nodes`. A new node with no measurements shows **No data**.

`/nodes/:nodeId` shows the same identity, status, last measurement, latest temperature, humidity, pressure, and battery, the sampling configuration, and the measurement chart for that node. The node page has the same period and measurement controls, without the multi-node selector. The pencil next to the name opens rename. An empty name, or a name longer than 80 characters, is rejected. The permanent identifier, MQTT topics, and stored measurements stay unchanged.

These requests require the owner access token described in Google sign-in.

| Method | Path | Result |
|---|---|---|
| `GET` | `/api/nodes` | Every node, including disabled nodes |
| `GET` | `/api/nodes/:id` | One node, or 404 |
| `POST` | `/api/nodes` | Register `{ nodeId, name, deviceType }`. `201` with the node, `400` for invalid fields, `409` when the identifier already exists |
| `PATCH` | `/api/nodes/:id` | `{ name }` and/or `{ enabled }`. The identifier is not changed |

`nodeId` is 1–64 characters: a letter or digit, then letters, digits, `.`, `_`, or `-`. `deviceType` allows spaces and `+` as well. `name` is 1–80 characters after trimming, without control characters.

To try registration without a second radio, open Nodes, choose **Add Node**, and enter `sensor-02`, `nRF52840`, and `Bedroom`. Publish one message to `weather/nodes/sensor-02/telemetry` with `"nodeId": "sensor-02"`. The node then leaves **No data** after the next refresh. Disable it and publish again: the backend log says the node is disabled, and the earlier row remains on the node page and in CSV export.

## Sampling configuration

`central-01` and `sensor-01` accept a fixed sampling interval. Other registered nodes do not. The node page shows the applied interval, presets from 5 seconds through 3600 seconds, and an estimate of measurements per hour and day. **Apply settings** asks the backend for a new interval. The page keeps polling and shows **Awaiting device confirmation** until the device reports that interval. The requested value is not shown as the applied value.

The firmware topics are separate from telemetry:

```text
weather/nodes/{nodeId}/config/set
weather/nodes/{nodeId}/config/state
```

A command is JSON, published at QoS 1 with retain:

```json
{ "samplingIntervalSec": 15, "revision": 3 }
```

The device reports the interval it actually applied, at QoS 0 with retain:

```json
{ "samplingIntervalSec": 15, "revision": 3, "status": "applied" }
```

The backend subscribes to `weather/nodes/+/config/state` and `weather/nodes/+/config/set`. Retained configuration messages are accepted. Retained telemetry is still ignored. A configuration message does not change `last_seen` and is not stored as a measurement.

Intervals are integers from 5 to 3600 seconds. Revision 0 is valid only with 60 seconds. Later revisions are positive integers up to 2147483647 and must be newer than the applied revision. The server chooses the revision. The browser cannot send one. The database does not fill in 60 seconds for existing nodes, because a device may already be using another interval.

`003_node_config.sql` adds `desired_interval_s`, `applied_interval_s`, `config_revision`, `applied_revision`, `config_updated_at`, `config_confirmed_at`, `config_publish_failed`, and `config_conflict` to `sensor_nodes`. Apply it with `npm run db:migrate` from the `backend` directory. Existing rows, enabled flags, and measurements stay in place.

```text
GET   /api/nodes/:id/config
PATCH /api/nodes/:id/config
```

`PATCH` accepts `{ "samplingIntervalSec": 15 }` and returns the configuration view. Both routes use the same owner token as the other data routes. A disabled node, an unsupported node, or a node whose applied configuration has not been seen yet is rejected. The HTTP request returns after the command is published or the publish fails. It does not wait for the device. A failed publish keeps the desired interval so **Apply settings** can send the same revision again. The backend does not publish a default interval when it starts.

On connect, retained state messages fill the applied interval and revision, including revisions that were already set with MQTT Explorer. A retained command with a higher revision stays pending. An older state message cannot replace a newer one. The same revision with a different interval is stored as a conflict.

To test without the radios, publish a retained state for `sensor-01` and then call `PATCH`. The simulated tests in `backend/tests/config.test.js` cover that path.

## Common troubleshooting

**The backend exits immediately and names missing variables.**  
Create `backend/.env` from `.env.example` and set `DB_PASSWORD` and `MQTT_PASSWORD`.

**`password authentication failed for user "weather_app"`.**  
The password in `.env` does not match the PostgreSQL role. The database name must be `weather_iot`.

**`database "weather_iot" does not exist`.**  
Create the role and database with the SQL in the environment section, then run `npm run db:migrate`.

**`relation "sensor_nodes" does not exist` or a missing `enabled` or configuration column.**  
The backend is connected to the database, and a migration has not been applied. Run `npm run db:migrate`. That adds the missing columns without deleting measurements.

**`ECONNREFUSED` on port 5432 or 1883.**  
PostgreSQL or Mosquitto is not running. Start that service, then start the backend again. An MQTT connection failure is logged and retried. The REST API keeps listening.

**MQTT Explorer connects, but nothing is stored.**  
Check the topic spelling, that `nodeId` matches the topic, and that retain is off. The backend log line `Rejected telemetry` includes the reason. Unknown devices need a row in `sensor_nodes` before their messages are accepted. A disabled node is rejected with `Node "…" is disabled` and its older rows stay stored.

**The dashboard says it cannot reach the backend.**  
Start the backend on port 3000, and open the UI through `npm run dev` or `npm run preview` so `/api` is proxied.

**`Port 3000 is already in use` or Vite refuses port 5173.**  
Stop the other process using that port, or set `PORT` in `.env` for the backend. The frontend dev server is fixed at 5173 so the documented address stays stable.

**A test sample is mixed with experimental data.**  
Delete the test rows with the SQL in the MQTT Explorer section before the experiment starts. That statement removes all measurements for `central-01` and `sensor-01`.

## Later work

This prototype is the storage and display base for later thesis work. Adaptive sampling, adaptive transmission intervals, extra sensors, battery percentage, sequence numbers, gateway buffering, device timestamps, energy experiments, and live browser updates are not part of this version. CSV export of the stored reception-time measurements is available from the reading history page and from `GET /api/measurements/export`.
