import assert from 'node:assert/strict';
import test from 'node:test';
import { buildNodeChart, splitByGaps } from '../src/services/chartSeries.js';

function at(start, stepMs, count, valueFor, idOffset = 0) {
  return Array.from({ length: count }, (_, index) => ({
    id: String(idOffset + index + 1),
    time: start + index * stepMs,
    receivedAt: new Date(start + index * stepMs).toISOString(),
    value: valueFor(index),
  }));
}

function flatValues(chart) {
  return chart.segments.flatMap((segment) => segment.map((point) => point.value));
}

test('breaks a line when a node stops reporting for much longer than its cadence', () => {
  const start = Date.parse('2026-12-14T00:00:00.000Z');
  const before = at(start, 15_000, 12, () => 20);
  const afterStart = before[before.length - 1].time + 10 * 60 * 1000;
  const after = at(afterStart, 15_000, 12, () => 21, 100);
  const chart = buildNodeChart([...before, ...after], 15);
  assert.equal(chart.segments.length, 2);
  assert.equal(chart.segments[0].length, 12);
  assert.equal(chart.segments[1].length, 12);
  assert.equal(chart.downsampled, false);
});

test('detects gaps independently for nodes that report at different times', () => {
  const start = Date.parse('2026-12-14T00:00:00.000Z');
  const central = at(start, 15_000, 10, () => 18);
  const sensor = at(start + 4_000, 20_000, 10, () => 19);
  const centralChart = splitByGaps(central, 15_000);
  const sensorChart = splitByGaps(sensor, 20_000);
  assert.equal(centralChart.length, 1);
  assert.equal(sensorChart.length, 1);
  const mixed = [...central, ...sensor].sort((left, right) => left.time - right.time);
  assert.equal(splitByGaps(central, 15_000).length, 1);
  assert.ok(mixed.some((point, index) => index > 0 && point.time - mixed[index - 1].time > 15_000));
});

test('uses the local cadence, so a slow steady interval is not a gap and a short hole is', () => {
  const start = Date.parse('2026-12-14T00:00:00.000Z');
  const slow = buildNodeChart(at(start, 300_000, 8, () => 10), 60);
  assert.equal(slow.segments.length, 1);

  const fast = at(start, 5_000, 10, () => 10);
  const resumed = at(fast[fast.length - 1].time + 20_000, 5_000, 10, () => 11, 50);
  const broken = buildNodeChart([...fast, ...resumed], 5);
  assert.equal(broken.segments.length, 2);
});

test('keeps the line when the sampling interval changes and reporting continues', () => {
  const start = Date.parse('2026-12-14T00:00:00.000Z');
  const first = at(start, 15_000, 10, () => 20);
  const secondStart = first[first.length - 1].time + 60_000;
  const second = at(secondStart, 60_000, 10, () => 21, 40);
  const chart = buildNodeChart([...first, ...second], 15);
  assert.equal(chart.segments.length, 1);
  assert.equal(chart.segments[0].length, 20);
});

test('keeps an isolated measurement as its own segment', () => {
  const start = Date.parse('2026-12-14T00:00:00.000Z');
  const dense = at(start, 15_000, 8, () => 20);
  const aloneTime = dense[dense.length - 1].time + 30 * 60 * 1000;
  const alone = {
    id: '90',
    time: aloneTime,
    receivedAt: new Date(aloneTime).toISOString(),
    value: 25,
  };
  const later = at(aloneTime + 30 * 60 * 1000, 15_000, 8, () => 22, 100);
  const chart = buildNodeChart([...dense, alone, ...later], 60);
  assert.equal(chart.segments.length, 3);
  assert.deepEqual(chart.segments[1].map((point) => point.id), ['90']);
});

test('uses a conservative 300 second cadence when the applied configuration is unknown', () => {
  const start = Date.parse('2026-12-14T00:00:00.000Z');
  const first = { id: '1', time: start, receivedAt: new Date(start).toISOString(), value: 1 };
  const nearby = {
    id: '2',
    time: start + 10 * 60 * 1000,
    receivedAt: new Date(start + 10 * 60 * 1000).toISOString(),
    value: 2,
  };
  const later = {
    id: '3',
    time: start + 30 * 60 * 1000,
    receivedAt: new Date(start + 30 * 60 * 1000).toISOString(),
    value: 3,
  };
  const continuous = buildNodeChart([first, nearby], null);
  assert.equal(continuous.segments.length, 1);
  const broken = buildNodeChart([first, later], null);
  assert.equal(broken.segments.length, 2);
});

test('does not treat valid adaptive intervals as chart gaps', () => {
  const start = Date.parse('2026-12-14T00:00:00.000Z');
  const adaptive = buildNodeChart(at(start, 300_000, 8, () => 10), 60, {
    samplingMode: 'adaptive_energy',
  });
  assert.equal(adaptive.segments.length, 1);

  const before = at(start, 60_000, 6, () => 20);
  const afterStart = before[before.length - 1].time + 20 * 60 * 1000;
  const after = at(afterStart, 60_000, 6, () => 21, 40);
  const outage = buildNodeChart([...before, ...after], 60, { samplingMode: 'adaptive_energy' });
  assert.equal(outage.segments.length, 2);
});

test('downsamples inside continuous segments and keeps gaps and extrema', () => {
  const start = Date.parse('2026-12-14T00:00:00.000Z');
  const left = at(start, 5_000, 80, (index) => (index === 10 ? -40 : index));
  const rightStart = left[left.length - 1].time + 60 * 60 * 1000;
  const right = at(rightStart, 5_000, 80, (index) => (index === 40 ? 250 : 5), 200);
  const chart = buildNodeChart([...left, ...right], 5, { target: 30 });
  assert.equal(chart.downsampled, true);
  assert.equal(chart.segments.length, 2);
  assert.ok(chart.segments[0].some((point) => point.value === -40));
  assert.ok(chart.segments[1].some((point) => point.value === 250));
  assert.ok(chart.segments[0].every((point) => point.time < rightStart));
  assert.ok(chart.segments[1].every((point) => point.time >= rightStart));
  const shown = chart.segments.reduce((sum, segment) => sum + segment.length, 0);
  assert.ok(shown <= 30);
  assert.ok(shown > 2);
});

test('does not merge separate segments to satisfy the point limit', () => {
  const start = Date.parse('2026-12-14T00:00:00.000Z');
  const points = [];
  let time = start;
  let id = 1;
  for (let burst = 0; burst < 12; burst += 1) {
    points.push({
      id: String(id),
      time,
      receivedAt: new Date(time).toISOString(),
      value: burst,
    });
    id += 1;
    time += 30 * 60 * 1000;
    for (let sample = 0; sample < 6; sample += 1) {
      points.push({
        id: String(id),
        time,
        receivedAt: new Date(time).toISOString(),
        value: 10,
      });
      id += 1;
      time += 15_000;
    }
    time += 30 * 60 * 1000;
  }
  const chart = buildNodeChart(points, 15, { target: 8 });
  assert.equal(chart.downsampled, true);
  assert.ok(chart.segments.length > 1);
  assert.ok(chart.segments.length <= 8);
  for (const segment of chart.segments) {
    const span = segment[segment.length - 1].time - segment[0].time;
    assert.ok(span < 5 * 60 * 1000);
  }
});
