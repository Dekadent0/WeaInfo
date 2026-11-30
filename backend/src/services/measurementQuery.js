import { decodeCursor } from './cursor.js';

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 500;

function invalid(error) {
  return { ok: false, error };
}

function readSingle(value, name) {
  if (Array.isArray(value)) {
    return invalid(`Invalid ${name} parameter.`);
  }
  return { ok: true, value };
}

function parseTimestamp(value, name) {
  if (typeof value !== 'string' || value.trim() === '') {
    return invalid(`Invalid ${name} timestamp.`);
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return invalid(`Invalid ${name} timestamp.`);
  }
  return { ok: true, value: date };
}

export function parseMeasurementQuery(query) {
  const limitResult = readSingle(query.limit, 'limit');
  if (!limitResult.ok) return limitResult;

  let limit = DEFAULT_LIMIT;
  if (limitResult.value !== undefined) {
    if (!/^\d+$/.test(limitResult.value)) {
      return invalid('Invalid limit. Expected an integer between 1 and 500.');
    }
    limit = Number(limitResult.value);
    if (limit < 1 || limit > MAX_LIMIT) {
      return invalid('Invalid limit. Expected an integer between 1 and 500.');
    }
  }

  const cursorResult = readSingle(query.cursor, 'cursor');
  if (!cursorResult.ok) return cursorResult;
  let cursor = null;
  if (cursorResult.value !== undefined) {
    cursor = decodeCursor(cursorResult.value);
    if (!cursor) return invalid('Invalid pagination cursor.');
  }

  const fromResult = readSingle(query.from, 'from');
  if (!fromResult.ok) return fromResult;
  let from = null;
  if (fromResult.value !== undefined) {
    const parsed = parseTimestamp(fromResult.value, 'from');
    if (!parsed.ok) return parsed;
    from = parsed.value;
  }

  const toResult = readSingle(query.to, 'to');
  if (!toResult.ok) return toResult;
  let to = null;
  if (toResult.value !== undefined) {
    const parsed = parseTimestamp(toResult.value, 'to');
    if (!parsed.ok) return parsed;
    to = parsed.value;
  }

  if (from && to && from.getTime() > to.getTime()) {
    return invalid('from must be earlier than or equal to to.');
  }

  return { ok: true, limit, cursor, from, to };
}
