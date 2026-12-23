import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CHART_METRICS,
  chartLegendEntries,
  chartRefreshMs,
  chartWindow,
  chartYDomain,
  DESELECTED_LEGEND_COLOR,
  formatChartAxis,
  metricDescription,
  toLinePoints,
  toggleNodeSelection,
} from './chartView.js';
import { chartMetricsForProfile, nodesForChartMetric } from './measurements.js';

test('toggles one node without changing the others', () => {
  assert.deepEqual(toggleNodeSelection(['central-01', 'sensor-01'], 'sensor-01'), ['central-01']);
  assert.deepEqual(toggleNodeSelection(['central-01'], 'sensor-02'), ['central-01', 'sensor-02']);
  assert.deepEqual(toggleNodeSelection(['central-01'], 'sensor-01'), ['central-01', 'sensor-01']);
});

test('lists every node in the legend and fades the ones that are hidden', () => {
  const nodes = [
    { id: 'central-01', name: 'Central node', enabled: true, color: '#087F6B' },
    { id: 'sensor-01', name: 'Sensor node 01', enabled: true, color: '#1769C2' },
    { id: 'sensor-02', name: 'Outdoor sensor', enabled: false, color: '#8A5A3A' },
  ];
  const entries = chartLegendEntries(nodes, ['central-01']);
  assert.deepEqual(entries.map((entry) => entry.name), [
    'Central node',
    'Sensor node 01',
    'Outdoor sensor',
  ]);
  assert.equal(entries[0].selected, true);
  assert.equal(entries[0].color, '#087F6B');
  assert.equal(entries[1].selected, false);
  assert.equal(entries[1].color, DESELECTED_LEGEND_COLOR);
  assert.equal(entries[2].selected, false);
  assert.equal(entries[2].color, DESELECTED_LEGEND_COLOR);
  assert.equal(chartLegendEntries(nodes, ['sensor-01'])[1].color, '#1769C2');
});

test('refreshes the hour and day charts faster than the longer ranges', () => {
  assert.equal(chartRefreshMs('1h'), 15_000);
  assert.equal(chartRefreshMs('24h'), 15_000);
  assert.equal(chartRefreshMs('7d'), 60_000);
  assert.equal(chartRefreshMs('30d'), 60_000);
});

test('uses a rolling window ending at the current time', () => {
  const now = Date.parse('2026-12-14T12:00:00.000Z');
  assert.deepEqual(chartWindow('1h', now), {
    from: Date.parse('2026-12-14T11:00:00.000Z'),
    to: now,
  });
  assert.deepEqual(chartWindow('24h', now), {
    from: Date.parse('2026-12-13T12:00:00.000Z'),
    to: now,
  });
  assert.equal(chartWindow('7d', now).from, Date.parse('2026-12-07T12:00:00.000Z'));
  assert.equal(chartWindow('30d', now).from, Date.parse('2026-11-14T12:00:00.000Z'));
});

test('inserts a break between segments and keeps an isolated point', () => {
  const points = toLinePoints([
    { points: [{ id: '1', receivedAt: '2026-12-14T00:00:00.000Z', value: 20 }] },
    {
      points: [
        { id: '2', receivedAt: '2026-12-14T02:00:00.000Z', value: 21 },
        { id: '3', receivedAt: '2026-12-14T02:01:00.000Z', value: 22 },
      ],
    },
  ]);
  assert.equal(points[0].isolated, true);
  assert.equal(points[1].value, null);
  assert.equal(points[1].gap, true);
  assert.equal(points[2].isolated, false);
  assert.equal(points[3].value, 22);
});

test('does not anchor the vertical axis at zero', () => {
  const domain = chartYDomain([20.5, 21.5]);
  assert.ok(domain[0] > 0);
  assert.ok(domain[0] < 20.5);
  assert.ok(domain[1] > 21.5);
  assert.deepEqual(chartYDomain([1013]), [1012, 1014]);
});

test('keeps temperature humidity and pressure and adds CO₂ and VOC Index', () => {
  assert.deepEqual(CHART_METRICS.map((metric) => metric.id), [
    'temperature',
    'humidity',
    'pressure',
    'co2',
    'vocIndex',
  ]);
  assert.equal(CHART_METRICS.find((metric) => metric.id === 'co2').unit, 'ppm');
  assert.equal(CHART_METRICS.find((metric) => metric.id === 'vocIndex').unit, '');
  assert.match(CHART_METRICS.find((metric) => metric.id === 'vocIndex').description, /not a concentration/);
});

test('shows only compatible nodes for the selected chart metric', () => {
  const nodes = [
    { id: 'central-01', profile: 'weather' },
    { id: 'sensor-01', profile: 'weather' },
    { id: 'sensor-02', profile: 'air_quality' },
  ];
  assert.deepEqual(nodesForChartMetric(nodes, 'humidity').map((node) => node.id), [
    'central-01',
    'sensor-01',
    'sensor-02',
  ]);
  assert.deepEqual(nodesForChartMetric(nodes, 'pressure').map((node) => node.id), [
    'central-01',
    'sensor-01',
  ]);
  assert.deepEqual(nodesForChartMetric(nodes, 'co2').map((node) => node.id), ['sensor-02']);
  assert.deepEqual(
    chartMetricsForProfile(CHART_METRICS, 'air_quality').map((metric) => metric.id),
    ['temperature', 'humidity', 'co2', 'vocIndex'],
  );
});

test('describes air quality chart metrics without calling VOC a concentration', () => {
  assert.match(metricDescription('vocIndex', false), /not a concentration/);
  assert.equal(
    metricDescription('co2', true),
    'Carbon dioxide readings from this node.',
  );
  assert.equal(
    metricDescription('vocIndex', true),
    'VOC Index readings from this node. This is an index, not a concentration.',
  );
});

test('labels a day with times and a longer range with dates', () => {
  const midnight = new Date(2026, 11, 14, 0, 0, 0);
  const afternoon = new Date(2026, 11, 14, 15, 30, 0);
  const newYear = new Date(2026, 0, 1, 8, 0, 0);
  assert.equal(formatChartAxis(afternoon, '1h'), '15:30');
  assert.equal(formatChartAxis(midnight, '24h'), '14.12 00:00');
  assert.equal(formatChartAxis(afternoon, '24h'), '15:30');
  assert.equal(formatChartAxis(afternoon, '7d'), '14.12');
  assert.equal(formatChartAxis(newYear, '30d'), '01.01.2026');
});
