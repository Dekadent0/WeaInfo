import { batteryPresentation, formatNumber, UNAVAILABLE } from './format.js';

export const WEATHER_PROFILE = 'weather';
export const AIR_QUALITY_PROFILE = 'air_quality';

const PROFILE_TILES = {
  [WEATHER_PROFILE]: ['temperature', 'humidity', 'pressure', 'battery'],
  [AIR_QUALITY_PROFILE]: ['temperature', 'humidity', 'co2', 'vocIndex', 'battery'],
};

const CHART_METRIC_PROFILES = {
  temperature: [WEATHER_PROFILE, AIR_QUALITY_PROFILE],
  humidity: [WEATHER_PROFILE, AIR_QUALITY_PROFILE],
  pressure: [WEATHER_PROFILE],
  co2: [AIR_QUALITY_PROFILE],
  vocIndex: [AIR_QUALITY_PROFILE],
};

export const HISTORY_COLUMNS = [
  { id: 'temperature', label: 'Temperature' },
  { id: 'humidity', label: 'Humidity' },
  { id: 'pressure', label: 'Pressure' },
  { id: 'co2', label: 'CO₂' },
  { id: 'vocIndex', label: 'VOC Index' },
  { id: 'battery', label: 'Battery' },
];

export function nodeProfile(node) {
  return node?.profile === AIR_QUALITY_PROFILE ? AIR_QUALITY_PROFILE : WEATHER_PROFILE;
}

export function profileLabel(profile) {
  return profile === AIR_QUALITY_PROFILE ? 'Air quality' : 'Weather';
}

export function tileIdsForProfile(profile) {
  return PROFILE_TILES[profile] ?? PROFILE_TILES[WEATHER_PROFILE];
}

export function chartMetricsForProfile(metrics, profile) {
  const allowed = nodeProfile({ profile });
  return metrics.filter((metric) => (CHART_METRIC_PROFILES[metric.id] ?? []).includes(allowed));
}

export function nodesForChartMetric(nodes, metric) {
  const allowed = new Set(CHART_METRIC_PROFILES[metric] ?? []);
  return nodes.filter((node) => allowed.has(nodeProfile(node)));
}

function finiteNumber(value) {
  if (value == null || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function formatQuantity(value, { integer = false } = {}) {
  const number = finiteNumber(value);
  if (number == null) return null;
  if (integer && Number.isInteger(number)) return String(number);
  return formatNumber(number);
}

export function formatHistoryCell(columnId, measurement) {
  if (!measurement) return '—';
  if (columnId === 'battery') {
    return batteryPresentation(measurement.batteryMv).value;
  }
  if (columnId === 'temperature') {
    const formatted = formatQuantity(measurement.temperature);
    return formatted == null ? '—' : `${formatted} °C`;
  }
  if (columnId === 'humidity') {
    const formatted = formatQuantity(measurement.humidity);
    return formatted == null ? '—' : `${formatted} %RH`;
  }
  if (columnId === 'pressure') {
    const formatted = formatQuantity(measurement.pressure);
    return formatted == null ? '—' : `${formatted} hPa`;
  }
  if (columnId === 'co2') {
    const formatted = formatQuantity(measurement.co2, { integer: true });
    return formatted == null ? '—' : `${formatted} ppm`;
  }
  if (columnId === 'vocIndex') {
    const formatted = formatQuantity(measurement.vocIndex, { integer: true });
    return formatted == null ? '—' : formatted;
  }
  return '—';
}

function tileValue(measurement, read) {
  if (!measurement) return UNAVAILABLE;
  const formatted = read(measurement);
  return formatted == null ? UNAVAILABLE : formatted;
}

export function measurementTiles(profile, measurement) {
  const labels = {
    temperature: 'Temperature',
    humidity: 'Humidity',
    pressure: 'Pressure',
    co2: 'CO₂',
    vocIndex: 'VOC Index',
    battery: 'Battery',
  };
  return tileIdsForProfile(profile).map((id) => {
    const tile = {
      id,
      label: labels[id],
      value: tileValue(measurement, (reading) => {
        if (id === 'temperature') {
          const formatted = formatQuantity(reading.temperature);
          return formatted == null ? null : `${formatted} °C`;
        }
        if (id === 'humidity') {
          const formatted = formatQuantity(reading.humidity);
          return formatted == null ? null : `${formatted} %RH`;
        }
        if (id === 'pressure') {
          const formatted = formatQuantity(reading.pressure);
          return formatted == null ? null : `${formatted} hPa`;
        }
        if (id === 'co2') {
          const formatted = formatQuantity(reading.co2, { integer: true });
          return formatted == null ? null : `${formatted} ppm`;
        }
        if (id === 'vocIndex') return formatQuantity(reading.vocIndex, { integer: true });
        return batteryPresentation(reading.batteryMv).value;
      }),
    };
    if (id === 'battery') {
      const presentation = batteryPresentation(measurement?.batteryMv);
      tile.title = presentation.title;
      tile.level = presentation.level;
    }
    return tile;
  });
}
