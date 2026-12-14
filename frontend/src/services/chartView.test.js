import assert from 'node:assert/strict';
import test from 'node:test';
import {
  chartLegendEntries,
  chartRefreshMs,
  chartWindow,
  chartYDomain,
  DESELECTED_LEGEND_COLOR,
  formatChartAxis,
  toLinePoints,
  toggleNodeSelection,
} from './chartView.js';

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

test('refreshes the day chart faster than the longer ranges', () => {
  assert.equal(chartRefreshMs('24h'), 15_000);
  assert.equal(chartRefreshMs('7d'), 60_000);
  assert.equal(chartRefreshMs('30d'), 60_000);
});

test('uses a rolling window ending at the current time', () => {
  const now = Date.parse('2026-12-14T12:00:00.000Z');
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

test('labels a day with times and a longer range with dates', () => {
  const midnight = new Date(2026, 11, 14, 0, 0, 0);
  const afternoon = new Date(2026, 11, 14, 15, 30, 0);
  const newYear = new Date(2026, 0, 1, 8, 0, 0);
  assert.equal(formatChartAxis(midnight, '24h'), '14.12 00:00');
  assert.equal(formatChartAxis(afternoon, '24h'), '15:30');
  assert.equal(formatChartAxis(afternoon, '7d'), '14.12');
  assert.equal(formatChartAxis(newYear, '30d'), '01.01.2026');
});
