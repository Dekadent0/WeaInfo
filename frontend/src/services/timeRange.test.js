import assert from 'node:assert/strict';
import test from 'node:test';
import { parseLocalDateTime, validateHistoryFilter } from './timeRange.js';

test('converts a local date and time to an ISO UTC timestamp', () => {
  const local = '2026-12-11T20:00:00';
  const parsed = parseLocalDateTime(local);
  const localDate = new Date(local);

  assert.equal(parsed.ok, true);
  assert.equal(parsed.iso, localDate.toISOString());
  assert.match(parsed.iso, /Z$/);
  assert.equal(Date.parse(parsed.iso), localDate.getTime());

  const utc = new Date(parsed.iso);
  const utcMinutes = utc.getUTCHours() * 60 + utc.getUTCMinutes();
  const localMinutes = localDate.getHours() * 60 + localDate.getMinutes();
  const expectedMinutes = (localMinutes + localDate.getTimezoneOffset() + 24 * 60) % (24 * 60);
  assert.equal(utcMinutes, expectedMinutes);
});

test('treats empty date fields as an unfiltered range', () => {
  const result = validateHistoryFilter({
    from: '',
    to: '',
    nodeIds: ['central-01', 'sensor-01'],
  });
  assert.equal(result.ok, true);
  assert.equal(result.from, null);
  assert.equal(result.to, null);
  assert.deepEqual(result.nodeIds, ['central-01', 'sensor-01']);
});

test('rejects a start time later than the end time', () => {
  const result = validateHistoryFilter({
    from: '2026-12-11T21:00:00',
    to: '2026-12-11T20:00:00',
    nodeIds: ['sensor-01'],
  });
  assert.equal(result.ok, false);
  assert.match(result.error, /earlier than or equal/);
});

test('parses a European local date and time into one UTC instant', () => {
  const parsed = parseLocalDateTime('10.12.2026 20:12:28');
  const expected = new Date(2026, 11, 10, 20, 12, 28);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.iso, expected.toISOString());
  assert.equal(new Date(parsed.iso).getTime(), expected.getTime());
  if (expected.getTimezoneOffset() === -120) {
    assert.equal(parsed.iso, '2026-12-10T18:12:28.000Z');
  }
});

test('accepts a range that crosses local midnight', () => {
  const result = validateHistoryFilter({
    from: '10.12.2026 23:30:00',
    to: '11.12.2026 00:30:00',
    nodeIds: ['sensor-01'],
  });
  assert.equal(result.ok, true);
  assert.ok(result.from < result.to);
  const start = new Date(result.from);
  const end = new Date(result.to);
  assert.equal(start.getDate(), 10);
  assert.equal(start.getHours(), 23);
  assert.equal(end.getDate(), 11);
  assert.equal(end.getHours(), 0);
});

test('rejects an empty node selection and an impossible date', () => {
  const missing = validateHistoryFilter({ from: '', to: '', nodeIds: [] });
  assert.equal(missing.ok, false);
  assert.match(missing.error, /at least one node/);

  const impossible = validateHistoryFilter({
    from: '2026-02-31T10:00:00',
    to: '',
    nodeIds: ['sensor-01'],
  });
  assert.equal(impossible.ok, false);
});
