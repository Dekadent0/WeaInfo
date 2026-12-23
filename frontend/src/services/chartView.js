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
        segment: segmentIndex,
      });
    }
  }
  return points;
}

const MIN_Y_SPAN = {
  temperature: 4,
  humidity: 10,
  pressure: 8,
  co2: 200,
  vocIndex: 40,
};

function niceStep(span, targetTicks = 5) {
  const raw = Math.max(span / targetTicks, Number.EPSILON);
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const residual = raw / magnitude;
  const nice = residual <= 1 ? 1 : residual <= 2 ? 2 : residual <= 5 ? 5 : 10;
  return nice * magnitude;
}

function expandToMinSpan(min, max, minSpan) {
  const span = max - min;
  if (span >= minSpan) return [min, max];
  const mid = (min + max) / 2;
  return [mid - minSpan / 2, mid + minSpan / 2];
}

export function chartYScale(values, metric = 'temperature') {
  const finite = values.filter((value) => Number.isFinite(value));
  if (finite.length === 0) return { domain: ['auto', 'auto'], ticks: undefined };
  const dataMin = Math.min(...finite);
  const dataMax = Math.max(...finite);
  const [rangeMin, rangeMax] = expandToMinSpan(dataMin, dataMax, MIN_Y_SPAN[metric] ?? 4);
  const paddedMin = Math.min(dataMin, rangeMin);
  const paddedMax = Math.max(dataMax, rangeMax);
  const pad = Math.max((paddedMax - paddedMin) * 0.06, 0);
  let min = paddedMin - pad;
  let max = paddedMax + pad;
  const step = niceStep(max - min);
  min = Math.floor(min / step) * step;
  max = Math.ceil(max / step) * step;
  if (min === max) {
    min -= step;
    max += step;
  }
  const ticks = [];
  for (let tick = min; tick <= max + step / 2; tick += step) {
    ticks.push(Number(tick.toFixed(6)));
  }
  return { domain: [min, max], ticks };
}

export function chartYDomain(values, metric) {
  return chartYScale(values, metric).domain;
}

export function nearestTooltipRows(seriesList, hoverTime, { snapMs = 0 } = {}) {
  if (!Number.isFinite(hoverTime)) return [];
  const rows = [];
  for (const series of seriesList ?? []) {
    const point = nearestPointInSegment(series.points, hoverTime, snapMs);
    if (!point) continue;
    rows.push({
      id: series.id,
      name: series.name,
      color: series.color,
      receivedAt: point.receivedAt,
      value: point.value,
    });
  }
  return rows;
}

function nearestPointInSegment(points, hoverTime, snapMs) {
  const finite = (points ?? []).filter((point) => Number.isFinite(point.value) && !point.gap);
  if (finite.length === 0) return null;
  const segments = new Map();
  for (const point of finite) {
    const key = point.segment ?? 0;
    if (!segments.has(key)) segments.set(key, []);
    segments.get(key).push(point);
  }

  let isolated = null;
  let isolatedDistance = Infinity;
  for (const segment of segments.values()) {
    const start = segment[0].time;
    const end = segment[segment.length - 1].time;
    if (segment.length === 1) {
      const distance = Math.abs(start - hoverTime);
      if (distance <= snapMs && distance < isolatedDistance) {
        isolated = segment[0];
        isolatedDistance = distance;
      }
      continue;
    }
    if (hoverTime < start || hoverTime > end) continue;
    let best = segment[0];
    for (const point of segment) {
      if (Math.abs(point.time - hoverTime) < Math.abs(best.time - hoverTime)) best = point;
    }
    return best;
  }
  return isolated;
}

export function chartHoverSnapMs(from, to) {
  const span = Number(to) - Number(from);
  if (!Number.isFinite(span) || span <= 0) return 0;
  return Math.max(span * 0.012, 15 * 1000);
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
