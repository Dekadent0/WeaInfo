export const CSV_HEADER = 'timestamp,node_id,temperature,humidity,pressure,co2,voc_index,battery_mv';

export function escapeCsvField(value) {
  const text = value == null ? '' : String(value);
  if (/[",\r\n]/.test(text)) {
    return `"${text.replaceAll('"', '""')}"`;
  }
  return text;
}

export function formatCsvRow(row) {
  return [
    row.timestamp,
    row.nodeId,
    row.temperature,
    row.humidity,
    row.pressure,
    row.co2,
    row.vocIndex,
    row.batteryMv,
  ].map(escapeCsvField).join(',');
}

function compactUtc(date) {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

export function buildExportFilename({ nodeIds, from, to }) {
  const joined = nodeIds.join('_');
  const nodePart = joined.length > 80 ? `${nodeIds.length}-nodes` : joined;
  let range = 'all-times';
  if (from && to) range = `${compactUtc(from)}-${compactUtc(to)}`;
  else if (from) range = `from-${compactUtc(from)}`;
  else if (to) range = `until-${compactUtc(to)}`;
  return `weainfo-${nodePart}-${range}.csv`;
}
