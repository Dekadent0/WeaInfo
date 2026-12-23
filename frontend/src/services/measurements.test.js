import assert from 'node:assert/strict';
import test from 'node:test';
import {
  chartMetricsForProfile,
  formatHistoryCell,
  measurementTiles,
  nodesForChartMetric,
  tileIdsForProfile,
} from './measurements.js';

const weatherReading = {
  temperature: 21.34,
  humidity: 58.42,
  pressure: 1015.11,
  co2: null,
  vocIndex: null,
  batteryMv: 4120,
};

const airReading = {
  temperature: 19.69406,
  humidity: 63.2044,
  pressure: null,
  co2: 744,
  vocIndex: 79,
  batteryMv: 148,
};

const warmingAirReading = {
  ...airReading,
  vocIndex: null,
};

const metrics = [
  { id: 'temperature', label: 'Temperature' },
  { id: 'humidity', label: 'Humidity' },
  { id: 'pressure', label: 'Pressure' },
  { id: 'co2', label: 'CO₂' },
  { id: 'vocIndex', label: 'VOC Index' },
];

test('weather cards show pressure and omit air quality tiles', () => {
  assert.deepEqual(tileIdsForProfile('weather'), ['temperature', 'humidity', 'pressure', 'battery']);
  const tiles = measurementTiles('weather', weatherReading);
  assert.deepEqual(tiles.map((tile) => tile.label), ['Temperature', 'Humidity', 'Pressure', 'Battery']);
  assert.equal(tiles.some((tile) => tile.label === 'CO₂' || tile.label === 'VOC Index'), false);
  assert.equal(tiles[2].value, '1015.11 hPa');
  assert.equal(tiles.find((tile) => tile.id === 'battery').level, 'high');
});

test('air quality cards show CO₂ and VOC Index and omit pressure', () => {
  assert.deepEqual(tileIdsForProfile('air_quality'), ['temperature', 'humidity', 'co2', 'vocIndex', 'battery']);
  const tiles = measurementTiles('air_quality', airReading);
  assert.deepEqual(tiles.map((tile) => tile.label), ['Temperature', 'Humidity', 'CO₂', 'VOC Index', 'Battery']);
  assert.equal(tiles.some((tile) => tile.label === 'Pressure'), false);
  assert.equal(tiles.find((tile) => tile.id === 'co2').value, '744 ppm');
  assert.equal(tiles.find((tile) => tile.id === 'vocIndex').value, '79');
  assert.equal(tiles.find((tile) => tile.id === 'battery').value, '—');
  assert.equal(tiles.find((tile) => tile.id === 'battery').level, null);
  assert.match(tiles.find((tile) => tile.id === 'battery').title, /unavailable/);
});

test('missing VOC Index stays unavailable and is never shown as zero', () => {
  const tiles = measurementTiles('air_quality', warmingAirReading);
  assert.equal(tiles.find((tile) => tile.id === 'vocIndex').value, '—');
  assert.equal(formatHistoryCell('vocIndex', warmingAirReading), '—');
  assert.equal(formatHistoryCell('co2', warmingAirReading), '744 ppm');
  assert.equal(formatHistoryCell('pressure', warmingAirReading), '—');
  assert.notEqual(formatHistoryCell('vocIndex', warmingAirReading), '0');
  assert.notEqual(formatHistoryCell('pressure', weatherReading), '—');
});

test('history shows a dash for unsupported weather air-quality fields', () => {
  assert.equal(formatHistoryCell('co2', weatherReading), '—');
  assert.equal(formatHistoryCell('vocIndex', weatherReading), '—');
  assert.equal(formatHistoryCell('pressure', weatherReading), '1015.11 hPa');
  assert.equal(formatHistoryCell('battery', weatherReading), '4.12 V');
});

test('chart metrics and legends follow the selected measurement', () => {
  const nodes = [
    { id: 'central-01', profile: 'weather', name: 'Central node' },
    { id: 'sensor-01', profile: 'weather', name: 'Sensor node 01' },
    { id: 'sensor-02', profile: 'air_quality', name: 'Air Quality Sensor' },
  ];
  assert.deepEqual(
    chartMetricsForProfile(metrics, 'air_quality').map((metric) => metric.id),
    ['temperature', 'humidity', 'co2', 'vocIndex'],
  );
  assert.deepEqual(
    chartMetricsForProfile(metrics, 'weather').map((metric) => metric.id),
    ['temperature', 'humidity', 'pressure'],
  );
  assert.deepEqual(nodesForChartMetric(nodes, 'temperature').map((node) => node.id), [
    'central-01',
    'sensor-01',
    'sensor-02',
  ]);
  assert.deepEqual(nodesForChartMetric(nodes, 'pressure').map((node) => node.id), [
    'central-01',
    'sensor-01',
  ]);
  assert.deepEqual(nodesForChartMetric(nodes, 'co2').map((node) => node.id), ['sensor-02']);
  assert.deepEqual(nodesForChartMetric(nodes, 'vocIndex').map((node) => node.id), ['sensor-02']);
});
