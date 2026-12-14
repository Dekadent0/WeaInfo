export const SAMPLING_PRESETS = [5, 15, 30, 60, 120, 300, 600, 3600];

export function parseSamplingInterval(value) {
  const text = String(value ?? '').trim();
  if (!/^\d+$/.test(text)) {
    return { ok: false, error: 'Enter a whole number of seconds from 5 to 3600.' };
  }
  const intervalSec = Number(text);
  if (intervalSec < 5 || intervalSec > 3600) {
    return { ok: false, error: 'Enter a whole number of seconds from 5 to 3600.' };
  }
  return { ok: true, intervalSec };
}

export function samplingEstimate(intervalSec) {
  return {
    perHour: 3600 / intervalSec,
    perDay: 86400 / intervalSec,
  };
}

export function formatSampleCount(value) {
  if (Number.isInteger(value)) return String(value);
  return value.toFixed(1);
}
