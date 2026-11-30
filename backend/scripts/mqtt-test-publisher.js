import mqtt from 'mqtt';
import { loadEnv } from '../src/config/env.js';

const samples = [
  {
    topic: 'weather/nodes/central-01/telemetry',
    payload: {
      nodeId: 'central-01',
      temperature: 21.34,
      humidity: 58.42,
      pressure: 1015.11,
      batteryMv: 4120,
    },
  },
  {
    topic: 'weather/nodes/sensor-01/telemetry',
    payload: {
      nodeId: 'sensor-01',
      temperature: 20.48,
      humidity: 49.62,
      pressure: 1015.08,
      batteryMv: 4170,
    },
  },
];

function connectClient(env) {
  const client = mqtt.connect(env.mqttUrl, {
    username: env.mqttUsername,
    password: env.mqttPassword,
    clientId: `weather-iot-test-publisher-${process.pid}`,
    clean: true,
    reconnectPeriod: 0,
    connectTimeout: 10000,
  });

  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      client.end(true);
      reject(new Error(`Timed out connecting to the MQTT broker at ${env.mqttUrl}.`));
    }, 10000);

    client.once('connect', () => {
      clearTimeout(timeout);
      resolve(client);
    });
    client.once('error', (err) => {
      clearTimeout(timeout);
      client.end(true);
      reject(err);
    });
  });
}

function publish(client, topic, payload) {
  return new Promise((resolve, reject) => {
    client.publish(topic, JSON.stringify(payload), { qos: 1 }, (err) => {
      if (err) reject(err);
      else resolve();
    });
  });
}

async function main() {
  console.warn(
    'These test messages are stored in PostgreSQL like live measurements. ' +
      'Remove them before collecting real experimental data.',
  );

  const env = loadEnv();
  const client = await connectClient(env);

  try {
    for (const sample of samples) {
      await publish(client, sample.topic, sample.payload);
      console.log(`Published ${sample.topic}`);
    }
  } finally {
    await new Promise((resolve) => client.end(false, {}, resolve));
  }
}

main().catch((err) => {
  console.error(`MQTT test publisher failed: ${err.message}`);
  process.exit(1);
});
