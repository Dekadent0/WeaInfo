import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const REQUIRED_VARIABLES = [
  'DB_HOST',
  'DB_PORT',
  'DB_NAME',
  'DB_USER',
  'DB_PASSWORD',
  'MQTT_URL',
  'MQTT_USERNAME',
  'MQTT_PASSWORD',
  'MQTT_TOPIC',
];

function requireInteger(name, value, { min, max }) {
  if (!/^\d+$/.test(value)) {
    throw new Error(`${name} must be an integer between ${min} and ${max}.`);
  }
  const parsed = Number(value);
  if (parsed < min || parsed > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}.`);
  }
  return parsed;
}

export function loadEnv() {
  const envPath = path.join(backendRoot, '.env');
  const result = dotenv.config({ path: envPath });

  const missing = REQUIRED_VARIABLES.filter((name) => {
    const value = process.env[name];
    return typeof value !== 'string' || value.trim() === '';
  });

  if (missing.length > 0) {
    const reason = result.error
      ? `Could not read ${envPath}.`
      : `${envPath} is missing required values.`;
    throw new Error(
      `${reason} Missing environment variables: ${missing.join(', ')}. ` +
        'Copy backend/.env.example to backend/.env and set the database and MQTT credentials.',
    );
  }

  const port = process.env.PORT && process.env.PORT.trim() !== ''
    ? requireInteger('PORT', process.env.PORT.trim(), { min: 1, max: 65535 })
    : 3000;
  const host = (process.env.HOST || '').trim() || '127.0.0.1';

  return {
    host,
    port,
    dbHost: process.env.DB_HOST,
    dbPort: requireInteger('DB_PORT', process.env.DB_PORT.trim(), { min: 1, max: 65535 }),
    dbName: process.env.DB_NAME,
    dbUser: process.env.DB_USER,
    dbPassword: process.env.DB_PASSWORD,
    mqttUrl: process.env.MQTT_URL,
    mqttUsername: process.env.MQTT_USERNAME,
    mqttPassword: process.env.MQTT_PASSWORD,
    mqttTopic: process.env.MQTT_TOPIC,
    mqttCaPath: (process.env.MQTT_CA_PATH || '').trim(),
    supabaseUrl: (process.env.SUPABASE_URL || '').trim(),
    supabasePublishableKey: (process.env.SUPABASE_PUBLISHABLE_KEY || '').trim(),
    authorizedUserId: (process.env.AUTHORIZED_USER_ID || '').trim(),
  };
}
