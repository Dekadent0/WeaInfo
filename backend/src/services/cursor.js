export function encodeCursor(measurement) {
  return Buffer.from(
    JSON.stringify({ receivedAt: measurement.receivedAt, id: measurement.id }),
    'utf8',
  ).toString('base64url');
}

export function decodeCursor(cursor) {
  if (typeof cursor !== 'string' || cursor.length === 0 || cursor.length > 512) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed !== 'object') return null;
    if (typeof parsed.id !== 'string' || !/^\d{1,19}$/.test(parsed.id)) return null;
    if (typeof parsed.receivedAt !== 'string') return null;
    const receivedAt = new Date(parsed.receivedAt);
    if (Number.isNaN(receivedAt.getTime())) return null;
    return { receivedAt, id: parsed.id };
  } catch {
    return null;
  }
}
