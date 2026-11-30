import mqtt from 'mqtt';
import { handleTelemetryMessage } from './handler.js';
import { isNewTelemetryPacket } from './validator.js';

export function startMqtt({ env, pool }) {
  const client = mqtt.connect(env.mqttUrl, {
    username: env.mqttUsername,
    password: env.mqttPassword,
    clientId: `weather-iot-backend-${process.pid}`,
    clean: true,
    reconnectPeriod: 5000,
    connectTimeout: 10000,
    resubscribe: true,
  });

  client.on('connect', () => {
    console.log(`Connected to MQTT broker at ${env.mqttUrl}`);
    // QoS 1 is the maximum accepted on this subscription. Devices may still publish at QoS 0.
    client.subscribe(env.mqttTopic, { qos: 1 }, (err) => {
      if (err) {
        console.error(`MQTT subscribe failed: ${err.message}`);
        return;
      }
      console.log(`Subscribed to ${env.mqttTopic} with QoS 1`);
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
    if (!isNewTelemetryPacket(packet)) {
      console.warn(`Ignoring retained telemetry on ${topic}`);
      return;
    }

    handleTelemetryMessage(pool, { topic, payload }).catch((err) => {
      console.error(`Failed to process message on ${topic}: ${err.message}`);
    });
  });

  return {
    isConnected() {
      return client.connected === true;
    },
    stop() {
      return new Promise((resolve) => {
        client.end(false, {}, resolve);
      });
    },
  };
}
