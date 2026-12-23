# WeaInfo production deployment

This document prepares the existing WeaInfo application for a single Ubuntu VPS. It does not deploy the server, create accounts, or change credentials.

The public website uses HTTPS. The public MQTT broker uses TLS on port 8883. PostgreSQL and the backend HTTP port stay on the loopback interface.

Local development is unchanged: Vite still serves the UI on port 5173 and proxies `/api` to the backend on `127.0.0.1:3000`.

## Target layout

```text
Internet
  |  HTTPS 443
  v
Nginx  -- static files from /var/www/weainfo
  |  /api  -->  127.0.0.1:3000  Node.js backend
  |
  +-- backend --> 127.0.0.1:5432 PostgreSQL
  +-- backend --> 127.0.0.1:1883 Mosquitto
Devices -- MQTT TLS 8883 --> Mosquitto
Browser -- Google sign-in --> existing Supabase project
```

Example files in this repository:

| File | Purpose |
|---|---|
| `backend/.env.production.example` | Backend environment placeholders |
| `frontend/.env.production.example` | Frontend build-time placeholders |
| `deploy/nginx/weainfo.conf` | HTTPS site and `/api` reverse proxy |
| `deploy/systemd/weainfo-backend.service` | Unattended backend process |
| `deploy/mosquitto/weainfo.conf` | Local MQTT plus public TLS listener |

Replace every placeholder before use. Do not copy local `.env` files onto the server.

## What the application already does

- The React app requests `/api/...` on the same origin. Production Nginx serves the built files and proxies `/api` to the backend. There is no frontend API host to configure.
- Google sign-in redirects to `window.location.origin`. The production HTTPS origin must be allowed in the existing Supabase project.
- `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` are compiled into the frontend at build time. Rebuild after changing them.
- The backend reads process environment variables first, then `backend/.env`. systemd can supply the same file with `EnvironmentFile`.
- `npm run db:migrate` applies `backend/migrations/001_init.sql` through `006_sampling_mode.sql` and can initialize a fresh database.
- The backend reconnects to MQTT every 5 seconds, resubscribes, republishes the retained gateway registry, and republishes pending sampling commands.
- Protected `/api` routes require the owner bearer token. The process has no CORS middleware, because the browser talks to the same HTTPS origin.
- `frontend/.env`, `backend/.env`, and other `.env.*` files are ignored by Git. Only the example files are tracked.

## Server packages

On Ubuntu, install Node.js 20 or later, PostgreSQL, Mosquitto, Nginx, and Certbot. Create a dedicated `weainfo` user for the backend. Keep SSH, 80, 443, and 8883 as the only public ports.

PostgreSQL must listen on localhost only. In `postgresql.conf`:

```text
listen_addresses = 'localhost'
```

Mosquitto must require a username and password, persist retained messages, keep 1883 on `127.0.0.1`, and expose 8883 with a certificate. Create separate broker users for the backend and the gateway if you want distinct credentials. Disable or replace any default Mosquitto listener that still binds 1883 on all interfaces before enabling `deploy/mosquitto/weainfo.conf`.

## Production environment

Copy the examples on the server. Do not commit the filled files.

```bash
sudo mkdir -p /opt/weainfo /var/www/weainfo
sudo chown weainfo:weainfo /opt/weainfo
# copy the repository to /opt/weainfo
cp /opt/weainfo/backend/.env.production.example /opt/weainfo/backend/.env
cp /opt/weainfo/frontend/.env.production.example /opt/weainfo/frontend/.env
```

Set these backend values:

| Variable | Production value |
|---|---|
| `HOST` | `127.0.0.1` |
| `PORT` | `3000` |
| `DB_HOST` | `127.0.0.1` |
| `DB_PORT` | `5432` |
| `DB_NAME` | `weather_iot` |
| `DB_USER` | `weather_app` |
| `DB_PASSWORD` | the production database password |
| `MQTT_URL` | `mqtt://127.0.0.1:1883` |
| `MQTT_USERNAME` | backend broker user |
| `MQTT_PASSWORD` | backend broker password |
| `MQTT_TOPIC` | `weather/nodes/+/telemetry` |
| `MQTT_CA_PATH` | leave empty when the backend uses the local MQTT listener |
| `SUPABASE_URL` | the existing Supabase project URL |
| `SUPABASE_PUBLISHABLE_KEY` | the existing publishable key |
| `AUTHORIZED_USER_ID` | leave empty until the owner has signed in once |

Set these frontend values before `npm run build`:

| Variable | Production value |
|---|---|
| `VITE_SUPABASE_URL` | the same Supabase project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | the same publishable key |

The publishable key is public by design. Do not put a Supabase secret key, service-role key, or Google client secret in either file.

If the backend itself must connect with `mqtts://`, set `MQTT_URL` to that TLS URL and set `MQTT_CA_PATH` to the CA file when the broker certificate is not already trusted by the system store. The planned layout keeps the backend on local `mqtt://127.0.0.1:1883`.

## Database

Create the role and database, then migrate:

```sql
CREATE ROLE weather_app LOGIN PASSWORD 'choose_a_password';
CREATE DATABASE weather_iot OWNER weather_app;
```

```bash
cd /opt/weainfo/backend
npm ci
npm run db:migrate
```

A fresh database receives the schema, `central-01`, `sensor-01`, and the later profile, removal, and sampling-mode columns. Re-running the migrator is safe.

## Frontend build

```bash
cd /opt/weainfo/frontend
npm ci
npm run build
sudo rsync -a --delete dist/ /var/www/weainfo/
```

`frontend/dist` is the static production site. Nginx must send unknown paths to `index.html` so React Router can open `/history`, `/nodes`, and `/nodes/:nodeId`.

## Backend service

```bash
sudo cp /opt/weainfo/deploy/systemd/weainfo-backend.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now weainfo-backend
sudo systemctl status weainfo-backend
```

The unit restarts the process after a crash or reboot. `SIGTERM` closes HTTP, MQTT, and the database pool. Confirm that `ss -lntp` shows the backend on `127.0.0.1:3000` only.

## Nginx and HTTPS

Point the domain at the VPS, then install the site and certificates:

```bash
sudo cp /opt/weainfo/deploy/nginx/weainfo.conf /etc/nginx/sites-available/weainfo
sudo ln -s /etc/nginx/sites-available/weainfo /etc/nginx/sites-enabled/weainfo
sudo nginx -t
sudo systemctl reload nginx
sudo certbot --nginx -d weainfo.example.com
```

Replace `weainfo.example.com` with the real hostname first. After HTTPS works, open `https://weainfo.example.com` and confirm that `/api` requests stay on that origin.

## Supabase and owner access

In the existing Supabase project:

1. Add `https://weainfo.example.com` as the Site URL and as an allowed redirect URL.
2. Keep the Google provider enabled.
3. Leave `AUTHORIZED_USER_ID` empty for the first production start.
4. Sign in once. The page shows **Access denied** and the account UUID.
5. Put that UUID in `AUTHORIZED_USER_ID`, then restart `weainfo-backend`.

A missing owner id denies every account. It does not grant access to the first Google login.

## MQTT devices

The gateway must publish to the public broker hostname on port 8883 with TLS and the device credentials. Firmware broker settings are outside this repository. Until those settings are updated, the VPS can store data only after the devices can reach the new broker.

After a broker or backend restart:

- Mosquitto persistence restores retained registry and configuration messages when persistence is enabled.
- The backend reconnects, resubscribes, republishes the retained registry, and republishes any sampling command whose desired revision is still ahead of the applied revision.

## Checks after the first start

```bash
sudo ss -lntp | grep -E '3000|5432|1883|8883|443'
curl -I https://weainfo.example.com/
curl -I https://weainfo.example.com/nodes
```

Expected results:

- 443 and 8883 are public.
- 3000, 5432, and 1883 listen on localhost only.
- `/` and `/nodes` return the frontend `index.html`.
- An unauthenticated `/api/nodes` request returns 401.
- The owner can sign in and see the dashboard.

## Remaining operational items

These steps need the real server, domain, certificates, and device settings. They are not done by this repository change:

- Provision the Ubuntu VPS, DNS name, and firewall.
- Issue HTTPS and MQTT TLS certificates.
- Create production database and broker passwords.
- Fill the production env files on the server.
- Add the HTTPS origin to Supabase.
- Set `AUTHORIZED_USER_ID` after the first owner login.
- Point the gateway firmware at the public MQTT TLS endpoint.
- Confirm that PostgreSQL and port 3000 are closed on the public interface.
