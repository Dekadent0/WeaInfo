import { createRequireOwner, rejectWithoutAuthService } from './auth/requireOwner.js';
import { createAuthClient, createSupabaseGetUser } from './auth/supabaseAuth.js';
import { createApp } from './app.js';
import { createPool } from './config/db.js';
import { loadEnv } from './config/env.js';
import { startMqtt } from './mqtt/client.js';

let env;
try {
  env = loadEnv();
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

const pool = createPool(env);
let mqtt;
try {
  mqtt = startMqtt({ env, pool });
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

function createAuthorize(config) {
  if (!config.supabaseUrl || !config.supabasePublishableKey) {
    console.error('Supabase URL or publishable key is not set. Protected API routes are closed.');
    return rejectWithoutAuthService;
  }
  const supabase = createAuthClient({
    url: config.supabaseUrl,
    publishableKey: config.supabasePublishableKey,
  });
  return createRequireOwner({
    getUser: createSupabaseGetUser(supabase),
    authorizedUserId: config.authorizedUserId,
  });
}

const app = createApp({ pool, mqtt, authorize: createAuthorize(env) });

pool.query('SELECT 1')
  .then(() => {
    console.log('Database connection ready');
  })
  .catch((err) => {
    console.error(`Database is not reachable: ${err.message}`);
  });

const server = app.listen(env.port, env.host, () => {
  console.log(`Backend listening on http://${env.host}:${env.port}`);
});

server.on('error', (err) => {
  console.error(`Failed to start HTTP server: ${err.message}`);
  process.exit(1);
});

async function shutdown() {
  console.log('Shutting down...');
  await new Promise((resolve) => server.close(resolve));
  await mqtt.stop();
  await pool.end();
  process.exit(0);
}

function onSignal() {
  shutdown().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}

process.on('SIGINT', onSignal);
process.on('SIGTERM', onSignal);
