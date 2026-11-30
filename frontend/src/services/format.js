export const ONLINE_THRESHOLD_MS = 180 * 1000;

export function formatNumber(value) {
  return Number(value).toFixed(2);
}

export function formatBatteryVolts(batteryMv) {
  return (batteryMv / 1000).toFixed(2);
}

export function formatReceivedAt(iso) {
  if (!iso) return 'No data';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'No data';
  const pad = (value) => String(value).padStart(2, '0');
  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export function formatAxisTime(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (value) => String(value).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export function isNodeOnline(receivedAt, now = Date.now()) {
  if (!receivedAt) return false;
  const received = new Date(receivedAt).getTime();
  if (Number.isNaN(received)) return false;
  return now - received <= ONLINE_THRESHOLD_MS;
}
