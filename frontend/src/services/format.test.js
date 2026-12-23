import assert from 'node:assert/strict';
import test from 'node:test';
import { formatAxisTime, formatBattery, formatDateTime, formatMetric, formatReceivedAt, formatTime } from './format.js';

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
  assert.equal(formatBattery(null), 'No data');
  assert.equal(formatMetric(0, 'ppm'), '0.00 ppm');
});

test('renders a UTC instant in the local timezone', () => {
  const iso = '2026-12-10T18:12:28.000Z';
  const date = new Date(iso);
  assert.equal(formatReceivedAt(iso), formatDateTime(date));
  if (date.getTimezoneOffset() === -120) {
    assert.equal(formatReceivedAt(iso), '10.12.2026 20:12:28');
  }
});
