import { readFileSync } from 'node:fs';
import mqtt from 'mqtt';
import { republishPendingConfigs } from '../services/configService.js';
import { syncGatewayRegistry } from '../services/registryService.js';
import { CONFIG_SET_TOPIC, CONFIG_STATE_TOPIC } from './configMessage.js';
import { REGISTRY_STATE_TOPIC } from './profiles.js';
import { routeMqttMessage } from './router.js';

function subscribeTo(client, topic, qos) {
  client.subscribe(topic, { qos }, (err) => {
    if (err) {
      console.error(`MQTT subscribe failed for ${topic}: ${err.message}`);
      return;
    }
    console.log(`Subscribed to ${topic} with QoS ${qos}`);
  });
}

export function startMqtt({ env, pool }) {
  const connectOptions = {
    username: env.mqttUsername,
    password: env.mqttPassword,
    clientId: `weather-iot-backend-${process.pid}`,
    clean: true,
    reconnectPeriod: 5000,
    connectTimeout: 10000,
    resubscribe: true,
  };
  if (env.mqttCaPath) {
    try {
      connectOptions.ca = readFileSync(env.mqttCaPath);
    } catch (err) {
      throw new Error(`Could not read MQTT_CA_PATH ${env.mqttCaPath}: ${err.message}`);
    }
  }

  const client = mqtt.connect(env.mqttUrl, connectOptions);

  const api = {
    isConnected() {
      return client.connected === true;
    },
    publish(topic, payload, options) {
      return new Promise((resolve, reject) => {
        if (client.connected !== true) {
          reject(new Error('MQTT broker is not connected'));
          return;
        }
        client.publish(topic, payload, options, (err) => {
          if (err) reject(err);
          else resolve();
        });
      });
    },
    stop() {
      return new Promise((resolve) => {
        client.end(false, {}, resolve);
      });
    },
  };

  client.on('connect', () => {
    console.log(`Connected to MQTT broker at ${env.mqttUrl}`);
    // Telemetry may arrive at QoS 0. Retained telemetry is ignored; retained configuration is kept.
    subscribeTo(client, env.mqttTopic, 1);
    subscribeTo(client, CONFIG_STATE_TOPIC, 0);
    subscribeTo(client, CONFIG_SET_TOPIC, 1);
    subscribeTo(client, REGISTRY_STATE_TOPIC, 1);
    syncGatewayRegistry(pool, api).catch((err) => {
      console.error(`Failed to publish gateway registry: ${err.message}`);
    });
    republishPendingConfigs(pool, api).catch((err) => {
      console.error(`Failed to republish pending configuration: ${err.message}`);
    });
  });

  client.on('reconnect', () => {
    console.log('Reconnecting to MQTT broker...');
  });

  client.on('close', () => {
    console.log('MQTT connection closed');
  });

  client.on('offline', () => {
    console.log('MQTT client offline');
  });

  client.on('error', (err) => {
    console.error(`MQTT error: ${err.message}`);
  });

  client.on('message', (topic, payload, packet) => {
    routeMqttMessage(pool, { topic, payload, packet }).catch((err) => {
      console.error(`Failed to process message on ${topic}: ${err.message}`);
    });
  });

  return api;
}
