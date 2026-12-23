import { nodeLineColor } from './nodeLayout.js';

export const DESELECTED_LEGEND_COLOR = '#98A2B3';

export const CHART_RANGES = [
  { id: '1h', label: '1 hour', refreshMs: 15 * 1000 },
  { id: '24h', label: '24 hours', refreshMs: 15 * 1000 },
  { id: '7d', label: '7 days', refreshMs: 60 * 1000 },
  { id: '30d', label: '30 days', refreshMs: 60 * 1000 },
];

export const CHART_METRICS = [
  {
    id: 'temperature',
    label: 'Temperature',
    unit: '°C',
    description: 'Temperature readings from each monitoring node.',
  },
  {
    id: 'humidity',
    label: 'Humidity',
    unit: '%RH',
    description: 'Relative humidity readings from each monitoring node.',
  },
  {
    id: 'pressure',
    label: 'Pressure',
    unit: 'hPa',
    description: 'Pressure readings from each monitoring node.',
  },
  {
    id: 'co2',
    label: 'CO₂',
    unit: 'ppm',
    description: 'Carbon dioxide readings from each air quality node.',
  },
  {
    id: 'vocIndex',
    label: 'VOC Index',
    unit: '',
    description: 'VOC Index readings from each air quality node. This is an index, not a concentration.',
  },
];

export function toggleNodeSelection(selectedIds, nodeId) {
  if (selectedIds.includes(nodeId)) {
    return selectedIds.filter((id) => id !== nodeId);
  }
  return [...selectedIds, nodeId];
}

export function chartLegendEntries(nodes, selectedIds) {
  return nodes.map((node, index) => {
    const selected = selectedIds.includes(node.id);
    return {
      id: node.id,
      name: node.name,
      selected,
      color: selected ? (node.color ?? nodeLineColor(index)) : DESELECTED_LEGEND_COLOR,
    };
  });
}

export function chartRefreshMs(range) {
  return CHART_RANGES.find((entry) => entry.id === range)?.refreshMs ?? CHART_RANGES[0].refreshMs;
}

export function metricDescription(metric, singleNode) {
  const entry = CHART_METRICS.find((item) => item.id === metric) ?? CHART_METRICS[0];
  if (!singleNode) return entry.description;
  return entry.description
    .replace('each monitoring node', 'this node')
    .replace('each air quality node', 'this node');
}

export function chartWindow(range, now = Date.now()) {
  if (range === '1h') return { from: now - 60 * 60 * 1000, to: now };
  const days = range === '30d' ? 30 : range === '7d' ? 7 : 1;
  return { from: now - days * 24 * 60 * 60 * 1000, to: now };
}

export function toLinePoints(segments) {
  const points = [];
  for (const [segmentIndex, segment] of (segments ?? []).entries()) {
    if (segmentIndex > 0 && points.length > 0) {
      const previous = points[points.length - 1];
      points.push({
        id: `gap-${segmentIndex}-${previous.id}`,
        time: previous.time + 1,
        value: null,
        gap: true,
        isolated: false,
      });
    }
    for (const point of segment.points ?? []) {
      const time = new Date(point.receivedAt).getTime();
      if (!Number.isFinite(time) || !Number.isFinite(point.value)) continue;
      points.push({
        id: point.id,
        time,
        receivedAt: point.receivedAt,
        value: point.value,
        isolated: (segment.points ?? []).length === 1,
        gap: false,
      });
    }
  }
  return points;
}

export function chartYDomain(values) {
  const finite = values.filter((value) => Number.isFinite(value));
  if (finite.length === 0) return ['auto', 'auto'];
  const min = Math.min(...finite);
  const max = Math.max(...finite);
  if (min === max) return [min - 1, max + 1];
  const pad = (max - min) * 0.08;
  return [min - pad, max + pad];
}

export function formatChartAxis(value, range) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = String(date.getFullYear());
  if (range === '1h' || range === '24h') {
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    const time = `${hours}:${minutes}`;
    if (date.getHours() === 0 && date.getMinutes() === 0) return `${day}.${month} ${time}`;
    return time;
  }
  if (date.getMonth() === 0 && date.getDate() === 1) return `${day}.${month}.${year}`;
  return `${day}.${month}`;
}
