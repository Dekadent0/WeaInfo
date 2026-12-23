const NODE_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

export const CHART_METRICS = {
  temperature: { column: 'temperature', unit: '°C' },
  humidity: { column: 'humidity', unit: '%RH' },
  pressure: { column: 'pressure', unit: 'hPa' },
  co2: { column: 'co2', unit: 'ppm' },
  vocIndex: { column: 'voc_index', unit: 'VOC Index' },
};

export const CHART_RANGES = {
  '1h': 60 * 60 * 1000,
  '24h': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
  '30d': 30 * 24 * 60 * 60 * 1000,
};

function invalid(error) {
  return { ok: false, error };
}

function readNodeIds(value) {
  if (value === undefined || value === null || value === '') {
    return invalid('Select at least one node.');
  }
  if (!Array.isArray(value) && typeof value !== 'string') {
    return invalid('Invalid node identifier.');
  }

  const parts = Array.isArray(value) ? value : [value];
  const nodeIds = [];
  const seen = new Set();
  for (const part of parts) {
    if (typeof part !== 'string') return invalid('Invalid node identifier.');
    for (const piece of part.split(',')) {
      const id = piece.trim();
      if (!id) continue;
      if (!NODE_ID_PATTERN.test(id)) return invalid(`Invalid node identifier "${id}".`);
      if (!seen.has(id)) {
        seen.add(id);
        nodeIds.push(id);
      }
    }
  }
  if (nodeIds.length === 0) return invalid('Select at least one node.');
  if (nodeIds.length > 100) return invalid('Too many node identifiers.');
  return { ok: true, value: nodeIds };
}

export function parseChartQuery(query) {
  const nodeIds = readNodeIds(query.nodeIds);
  if (!nodeIds.ok) return nodeIds;

  if (Array.isArray(query.metric) || typeof query.metric !== 'string' || !CHART_METRICS[query.metric]) {
    return invalid('Invalid metric. Expected temperature, humidity, pressure, co2, or vocIndex.');
  }
  if (Array.isArray(query.range) || typeof query.range !== 'string' || !CHART_RANGES[query.range]) {
    return invalid('Invalid range. Expected 1h, 24h, 7d, or 30d.');
  }

  return {
    ok: true,
    nodeIds: nodeIds.value,
    metric: query.metric,
    range: query.range,
  };
}
