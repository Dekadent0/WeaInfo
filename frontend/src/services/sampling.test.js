import assert from 'node:assert/strict';
import test from 'node:test';
import { nodePresence, offlineThresholdMs } from './format.js';
import {
  appliedSummary,
  parseSamplingInterval,
  preservedFixedInterval,
  samplingControls,
  samplingEstimate,
  showsModeSelector,
} from './sampling.js';

test('uses the confirmed interval for the offline threshold', () => {
  assert.equal(offlineThresholdMs(null), 180000);
  assert.equal(offlineThresholdMs(15), 180000);
  assert.equal(offlineThresholdMs(120), 360000);
  assert.equal(offlineThresholdMs(3600), 10800000);
  assert.equal(offlineThresholdMs(60, 'adaptive_energy'), 900000);
  const now = Date.parse('2026-12-14T00:10:00.000Z');
  const seen = '2026-12-14T00:00:00.000Z';
  assert.equal(nodePresence({ lastSeen: seen, now, appliedIntervalSec: 60 }), 'offline');
  assert.equal(nodePresence({ lastSeen: seen, now, appliedIntervalSec: 300 }), 'online');
  assert.equal(nodePresence({
    lastSeen: seen,
    now,
    appliedIntervalSec: 60,
    appliedSamplingMode: 'adaptive_energy',
  }), 'online');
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
  assert.equal(parseSamplingInterval('20', { min: 30, max: 3600 }).ok, false);
  assert.equal(parseSamplingInterval('30', { min: 30, max: 3600 }).ok, true);
  assert.deepEqual(samplingEstimate(15), { perHour: 240, perDay: 5760 });
});

test('shows sampling controls that match each node capability set', () => {
  const central = samplingControls({
    capabilities: { modes: ['fixed'], minIntervalSec: 5, maxIntervalSec: 3600 },
  });
  const sensor = samplingControls({
    capabilities: { modes: ['fixed', 'adaptive_energy'], minIntervalSec: 5, maxIntervalSec: 3600 },
  });
  const air = samplingControls({
    capabilities: { modes: ['fixed'], minIntervalSec: 30, maxIntervalSec: 3600 },
  });
  assert.equal(central.showModeSelector, false);
  assert.equal(sensor.showModeSelector, true);
  assert.equal(air.showModeSelector, false);
  assert.equal(air.minIntervalSec, 30);
  assert.equal(showsModeSelector({ capabilities: { modes: ['fixed'] } }), false);
  assert.equal(showsModeSelector({ capabilities: { modes: ['fixed', 'adaptive_energy'] } }), true);
});

test('preserves the stored fixed interval and does not present it as the adaptive rate', () => {
  assert.equal(preservedFixedInterval({
    desiredIntervalSec: 45,
    appliedIntervalSec: 60,
  }), '45');
  assert.equal(appliedSummary({
    appliedSamplingMode: 'adaptive_energy',
    appliedIntervalSec: 60,
  }), 'Adaptive, adjusting between 15 and 300 seconds');
  assert.equal(appliedSummary({
    appliedSamplingMode: 'adaptive_precision',
    appliedIntervalSec: 60,
  }), 'Adaptive (precision)');
  assert.equal(appliedSummary({
    appliedSamplingMode: 'fixed',
    appliedIntervalSec: 60,
  }), '60 s');
});
