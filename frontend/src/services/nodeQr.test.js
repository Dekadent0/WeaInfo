import assert from 'node:assert/strict';
import test from 'node:test';
import { parseNodeQr, validateDisplayName, validateManualNode } from './nodeQr.js';

const sample = JSON.stringify({
  type: 'weainfo-node',
  nodeId: 'sensor-02',
  deviceType: 'nRF52840',
});

test('accepts a WeaInfo node QR payload', () => {
  const parsed = parseNodeQr(sample);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.nodeId, 'sensor-02');
  assert.equal(parsed.deviceType, 'nRF52840');
});

test('rejects invalid and unsupported QR payloads', () => {
  assert.match(parseNodeQr('not-json').error, /JSON/);
  assert.match(parseNodeQr(JSON.stringify({ type: 'other', nodeId: 'sensor-02' })).error, /not a WeaInfo node/);
  assert.match(parseNodeQr(JSON.stringify({
    type: 'weainfo-node',
    nodeId: 'bad id',
    deviceType: 'nRF52840',
  })).error, /identifier/);
  assert.match(parseNodeQr(JSON.stringify({
    type: 'weainfo-node',
    nodeId: 'sensor-02',
    deviceType: '',
  })).error, /device type/);
});

test('validates display names and manual registration', () => {
  assert.equal(validateDisplayName('  Living room  ').name, 'Living room');
  assert.match(validateDisplayName('   ').error, /display name/);
  assert.match(validateDisplayName('x'.repeat(81)).error, /80/);
  const manual = validateManualNode({
    nodeId: 'sensor-02',
    deviceType: 'nRF52840',
    profile: 'air_quality',
    name: 'Bedroom',
  });
  assert.equal(manual.ok, true);
  assert.equal(manual.profile, 'air_quality');
  assert.equal(validateManualNode({ nodeId: '', deviceType: 'nRF52840', profile: 'weather', name: 'Bedroom' }).ok, false);
  assert.equal(validateManualNode({ nodeId: 'sensor-02', deviceType: 'nRF52840', name: 'Bedroom' }).ok, false);
});
