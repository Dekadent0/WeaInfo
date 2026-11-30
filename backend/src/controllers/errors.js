const CONNECTION_ERRORS = new Set([
  'ECONNREFUSED',
  'ENOTFOUND',
  'ETIMEDOUT',
  'ECONNRESET',
  'EAI_AGAIN',
  '57P01',
  '08000',
  '08001',
  '08003',
  '08004',
  '08006',
  '53300',
  '28P01',
  '3D000',
]);

export function sendDatabaseError(res, err) {
  console.error(err);
  if (CONNECTION_ERRORS.has(err.code)) {
    res.status(503).json({ error: 'Database unavailable' });
    return;
  }
  res.status(500).json({ error: 'Database error' });
}
