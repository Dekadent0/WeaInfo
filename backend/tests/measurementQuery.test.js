import assert from 'node:assert/strict';
import test from 'node:test';
import { encodeCursor, decodeCursor } from '../src/services/cursor.js';
import { parseMeasurementQuery } from '../src/services/measurementQuery.js';

test('defaults the history page size to 50', () => {
  const result = parseMeasurementQuery({});
  assert.equal(result.ok, true);
  assert.equal(result.limit, 50);
  assert.equal(result.cursor, null);
  assert.equal(result.from, null);
  assert.equal(result.to, null);
});

test('accepts a limit at the maximum of 500', () => {
  const result = parseMeasurementQuery({ limit: '500' });
  assert.equal(result.ok, true);
  assert.equal(result.limit, 500);
});

test('rejects a limit outside 1 to 500', () => {
  for (const limit of ['0', '501', '50.5', 'abc', '-1']) {
    const result = parseMeasurementQuery({ limit });
    assert.equal(result.ok, false, limit);
    assert.match(result.error, /limit/i);
  }
});

test('rejects an invalid pagination cursor', () => {
  const result = parseMeasurementQuery({ cursor: '%%%' });
  assert.equal(result.ok, false);
  assert.equal(result.error, 'Invalid pagination cursor.');
});

test('round-trips a cursor that includes the timestamp and id', () => {
  const encoded = encodeCursor({
    receivedAt: '2026-11-29T03:28:00.000Z',
    id: '125',
  });
  const parsed = parseMeasurementQuery({ cursor: encoded, limit: '10' });
  assert.equal(parsed.ok, true);
  assert.equal(parsed.limit, 10);
  assert.equal(parsed.cursor.id, '125');
  assert.equal(parsed.cursor.receivedAt.toISOString(), '2026-11-29T03:28:00.000Z');
  assert.deepEqual(decodeCursor(encoded).id, '125');
});

test('rejects a from timestamp that is later than to', () => {
  const result = parseMeasurementQuery({
    from: '2026-11-30T00:00:00.000Z',
    to: '2026-11-29T00:00:00.000Z',
  });
  assert.equal(result.ok, false);
  assert.match(result.error, /from/);
});
