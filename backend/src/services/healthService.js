export async function getHealth(pool, mqtt) {
  let database = 'error';
  try {
    await pool.query('SELECT 1');
    database = 'ok';
  } catch (err) {
    console.error(`Database health check failed: ${err.message}`);
  }

  const mqttStatus = mqtt.isConnected() ? 'connected' : 'disconnected';
  let status = 'ok';
  if (database !== 'ok') status = 'error';
  else if (mqttStatus !== 'connected') status = 'degraded';

  return {
    httpStatus: database === 'ok' ? 200 : 503,
    body: {
      status,
      backend: 'ok',
      database,
      mqtt: mqttStatus,
    },
  };
}
