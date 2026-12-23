export const ONLINE_THRESHOLD_MS = 180 * 1000;

/**
 * Explicit European presentation. Separators are fixed here so the result does
 * not follow the operating-system locale. hourCycle h23 is 00–23.
 */
export const DATE_TIME_FORMAT = {
  locale: 'en-GB',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
  hour12: false,
};

const dateTimeFormatter = new Intl.DateTimeFormat(DATE_TIME_FORMAT.locale, {
  day: DATE_TIME_FORMAT.day,
  month: DATE_TIME_FORMAT.month,
  year: DATE_TIME_FORMAT.year,
  hour: DATE_TIME_FORMAT.hour,
  minute: DATE_TIME_FORMAT.minute,
  second: DATE_TIME_FORMAT.second,
  hourCycle: DATE_TIME_FORMAT.hourCycle,
  hour12: DATE_TIME_FORMAT.hour12,
});

const timeFormatter = new Intl.DateTimeFormat(DATE_TIME_FORMAT.locale, {
  hour: DATE_TIME_FORMAT.hour,
  minute: DATE_TIME_FORMAT.minute,
  second: DATE_TIME_FORMAT.second,
  hourCycle: DATE_TIME_FORMAT.hourCycle,
  hour12: DATE_TIME_FORMAT.hour12,
});

function partMap(formatter, date) {
  const map = {};
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== 'literal') map[part.type] = part.value;
  }
  return map;
}

function padHour(value) {
  return String(value).padStart(2, '0');
}

export function formatDate(date) {
  const part = partMap(dateTimeFormatter, date);
  return `${part.day}.${part.month}.${part.year}`;
}

export function formatTime(date) {
  const part = partMap(timeFormatter, date);
  return `${padHour(part.hour)}:${part.minute}:${part.second}`;
}

export function formatDateTime(date) {
  return `${formatDate(date)} ${formatTime(date)}`;
}

export function formatNumber(value) {
  if (value == null || value === '') return null;
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  return number.toFixed(2);
}

export function formatMetric(value, unit) {
  const formatted = formatNumber(value);
  if (formatted == null) return 'No data';
  return unit ? `${formatted} ${unit}` : formatted;
}

export const UNAVAILABLE = '—';
export const BATTERY_UNAVAILABLE_BELOW_MV = 1000;
export const BATTERY_UNAVAILABLE_TITLE = 'Battery voltage is unavailable.';

export function isBatteryReadingUnavailable(batteryMv) {
  if (batteryMv == null || batteryMv === '') return true;
  const number = Number(batteryMv);
  return !Number.isFinite(number) || number < BATTERY_UNAVAILABLE_BELOW_MV;
}

export function formatBatteryVolts(batteryMv) {
  if (isBatteryReadingUnavailable(batteryMv)) return null;
  return (Number(batteryMv) / 1000).toFixed(2);
}

export function formatBattery(batteryMv) {
  const formatted = formatBatteryVolts(batteryMv);
  return formatted == null ? UNAVAILABLE : `${formatted} V`;
}

export function batteryLevel(batteryMv) {
  if (isBatteryReadingUnavailable(batteryMv)) return null;
  const volts = Number(batteryMv) / 1000;
  if (volts >= 3.9) return 'high';
  if (volts >= 3.6) return 'medium';
  return 'low';
}

export function batteryPresentation(batteryMv) {
  const unavailable = isBatteryReadingUnavailable(batteryMv);
  const level = batteryLevel(batteryMv);
  return {
    value: formatBattery(batteryMv),
    title: unavailable
      ? BATTERY_UNAVAILABLE_TITLE
      : `Approximate battery level: ${level}. This is based on voltage, not a charge percentage.`,
    level,
  };
}

export function formatReceivedAt(iso) {
  if (!iso) return 'No data';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'No data';
  return formatDateTime(date);
}

export function formatAxisTime(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return formatTime(date);
}

export function expectedMaxIntervalSec(appliedIntervalSec, samplingMode = null) {
  if (samplingMode === 'adaptive_energy' || samplingMode === 'adaptive_precision') return 300;
  if (!Number.isInteger(appliedIntervalSec) || appliedIntervalSec < 5) return null;
  return appliedIntervalSec;
}

export function offlineThresholdMs(appliedIntervalSec, samplingMode = null) {
  const expected = expectedMaxIntervalSec(appliedIntervalSec, samplingMode);
  if (expected == null) return ONLINE_THRESHOLD_MS;
  return Math.max(ONLINE_THRESHOLD_MS, 3 * expected * 1000);
}

export function isNodeOnline(receivedAt, now = Date.now(), appliedIntervalSec = null, samplingMode = null) {
  if (!receivedAt) return false;
  const received = new Date(receivedAt).getTime();
  if (Number.isNaN(received)) return false;
  return now - received <= offlineThresholdMs(appliedIntervalSec, samplingMode);
}

export function nodePresence({
  enabled = true,
  lastSeen,
  now = Date.now(),
  appliedIntervalSec = null,
  appliedSamplingMode = null,
} = {}) {
  if (enabled === false) return 'disabled';
  if (!lastSeen) return 'nodata';
  return isNodeOnline(lastSeen, now, appliedIntervalSec, appliedSamplingMode) ? 'online' : 'offline';
}
