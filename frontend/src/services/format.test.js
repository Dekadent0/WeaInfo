import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BATTERY_UNAVAILABLE_TITLE,
  batteryLevel,
  batteryPresentation,
  formatAxisTime,
  formatBattery,
  formatDateTime,
  formatMetric,
  formatReceivedAt,
  formatTime,
} from './format.js';

test('formats local date and time as DD.MM.YYYY HH:mm:ss', () => {
  const date = new Date(2026, 11, 10, 20, 12, 28);
  assert.equal(formatDateTime(date), '10.12.2026 20:12:28');
  assert.equal(formatTime(date), '20:12:28');
  assert.equal(formatAxisTime(date), '20:12:28');
  assert.doesNotMatch(formatDateTime(date), /AM|PM|am|pm|\//);
});

test('formats midnight as 00:00:00', () => {
  const date = new Date(2026, 11, 10, 0, 0, 0);
  assert.equal(formatTime(date), '00:00:00');
});

test('does not replace missing metrics with zero', () => {
  assert.equal(formatMetric(null, 'hPa'), 'No data');
  assert.equal(formatMetric(undefined, 'ppm'), 'No data');
  assert.equal(formatBattery(null), '—');
  assert.equal(formatMetric(0, 'ppm'), '0.00 ppm');
});

test('treats battery readings below 1 V as unavailable without changing valid voltages', () => {
  assert.equal(formatBattery(30), '—');
  assert.equal(formatBattery(148), '—');
  assert.equal(formatBattery(999), '—');
  assert.equal(formatBattery(1000), '1.00 V');
  assert.equal(formatBattery(4120), '4.12 V');
  assert.equal(batteryPresentation(30).title, BATTERY_UNAVAILABLE_TITLE);
  assert.equal(batteryPresentation(30).level, null);
  assert.equal(batteryPresentation(4120).level, 'high');
  assert.match(batteryPresentation(4120).title, /voltage, not a charge percentage/);
});

test('maps battery voltage to approximate high, medium and low levels', () => {
  assert.equal(batteryLevel(3900), 'high');
  assert.equal(batteryLevel(4120), 'high');
  assert.equal(batteryLevel(3890), 'medium');
  assert.equal(batteryLevel(3600), 'medium');
  assert.equal(batteryLevel(3590), 'low');
  assert.equal(batteryLevel(1000), 'low');
  assert.equal(batteryLevel(999), null);
  assert.equal(batteryLevel(null), null);
});

test('renders a UTC instant in the local timezone', () => {
  const iso = '2026-12-10T18:12:28.000Z';
  const date = new Date(iso);
  assert.equal(formatReceivedAt(iso), formatDateTime(date));
  if (date.getTimezoneOffset() === -120) {
    assert.equal(formatReceivedAt(iso), '10.12.2026 20:12:28');
  }
});
