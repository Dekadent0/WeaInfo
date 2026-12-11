const LOCAL_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?$/;
const EUROPEAN_DATE_TIME = /^(\d{2})\.(\d{2})\.(\d{4})[ T](\d{2}):(\d{2}):(\d{2})$/;

export function canonicalToEuropean(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value || '');
  if (!match) return '';
  const [, year, month, day, hour, minute, second = '00'] = match;
  return `${day}.${month}.${year} ${hour}:${minute}:${second}`;
}

export function normalizeLocalInput(value) {
  const trimmed = String(value).trim();
  const european = EUROPEAN_DATE_TIME.exec(trimmed);
  if (!european) return trimmed;
  const [, day, month, year, hour, minute, second] = european;
  return `${year}-${month}-${day}T${hour}:${minute}:${second}`;
}

export function parseLocalDateTime(value) {
  if (value == null || String(value).trim() === '') {
    return { ok: true, iso: null };
  }
  const normalized = normalizeLocalInput(value);
  if (typeof normalized !== 'string' || !LOCAL_DATE_TIME.test(normalized)) {
    return { ok: false, error: 'Enter a valid date and time.' };
  }
  value = normalized;

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return { ok: false, error: 'Enter a valid date and time.' };
  }

  const [datePart, timePart] = value.split('T');
  const [year, month, day] = datePart.split('-').map(Number);
  const [hour, minute, second = 0] = timePart.split(':').map(Number);
  if (
    date.getFullYear() !== year
    || date.getMonth() + 1 !== month
    || date.getDate() !== day
    || date.getHours() !== hour
    || date.getMinutes() !== minute
    || date.getSeconds() !== Math.floor(second)
  ) {
    return { ok: false, error: 'That time does not exist in the local timezone.' };
  }

  return { ok: true, iso: date.toISOString() };
}

export function validateHistoryFilter({ from, to, nodeIds }) {
  if (!Array.isArray(nodeIds) || nodeIds.length === 0) {
    return { ok: false, error: 'Select at least one node.' };
  }

  const fromResult = parseLocalDateTime(from);
  if (!fromResult.ok) return { ok: false, error: 'The start time is not valid.' };
  const toResult = parseLocalDateTime(to);
  if (!toResult.ok) return { ok: false, error: 'The end time is not valid.' };

  if (
    fromResult.iso
    && toResult.iso
    && Date.parse(fromResult.iso) > Date.parse(toResult.iso)
  ) {
    return { ok: false, error: 'The start time must be earlier than or equal to the end time.' };
  }

  return {
    ok: true,
    from: fromResult.iso,
    to: toResult.iso,
    nodeIds: [...nodeIds],
  };
}
