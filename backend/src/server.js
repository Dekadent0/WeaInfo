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
const mqtt = startMqtt({ env, pool });
const app = createApp({ pool, mqtt });

pool.query('SELECT 1')
  .then(() => {
    console.log('Database connection ready');
  })
  .catch((err) => {
    console.error(`Database is not reachable: ${err.message}`);
  });

const server = app.listen(env.port, () => {
  console.log(`Backend listening on http://localhost:${env.port}`);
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
