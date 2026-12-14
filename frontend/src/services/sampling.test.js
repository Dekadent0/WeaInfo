import assert from 'node:assert/strict';
import test from 'node:test';
import { nodePresence, offlineThresholdMs } from './format.js';
import { parseSamplingInterval, samplingEstimate } from './sampling.js';

test('uses the confirmed interval for the offline threshold', () => {
  assert.equal(offlineThresholdMs(null), 180000);
  assert.equal(offlineThresholdMs(15), 180000);
  assert.equal(offlineThresholdMs(120), 360000);
  assert.equal(offlineThresholdMs(3600), 10800000);
  const now = Date.parse('2026-12-14T00:10:00.000Z');
  const seen = '2026-12-14T00:00:00.000Z';
  assert.equal(nodePresence({ lastSeen: seen, now, appliedIntervalSec: 60 }), 'offline');
  assert.equal(nodePresence({ lastSeen: seen, now, appliedIntervalSec: 300 }), 'online');
  assert.equal(nodePresence({
    enabled: false,
    lastSeen: seen,
    now,
    appliedIntervalSec: 300,
  }), 'disabled');
  assert.equal(nodePresence({ lastSeen: null, appliedIntervalSec: 300 }), 'nodata');
});

test('accepts only whole sampling intervals from 5 to 3600 seconds', () => {
  assert.equal(parseSamplingInterval('15').intervalSec, 15);
  assert.equal(parseSamplingInterval('3600').ok, true);
  assert.equal(parseSamplingInterval('4').ok, false);
  assert.equal(parseSamplingInterval('15.5').ok, false);
  assert.equal(parseSamplingInterval('').ok, false);
  assert.deepEqual(samplingEstimate(15), { perHour: 240, perDay: 5760 });
});
