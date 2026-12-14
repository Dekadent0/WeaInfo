const OWNER_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function bearerToken(header) {
  if (typeof header !== 'string') return '';
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return match ? match[1] : '';
}

export function rejectWithoutAuthService(req, res) {
  const header = req.get('authorization') || '';
  if (!/^Bearer\s+\S+$/i.test(String(header).trim())) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  res.status(503).json({ error: 'Authentication service unavailable' });
}

export function createRequireOwner({ getUser, authorizedUserId }) {
  const configured = typeof authorizedUserId === 'string' ? authorizedUserId.trim() : '';
  const ownerId = OWNER_ID_PATTERN.test(configured) ? configured.toLowerCase() : '';

  return async function requireOwner(req, res, next) {
    const token = bearerToken(req.get('authorization'));
    if (!token) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    let user;
    try {
      user = await getUser(token);
    } catch (error) {
      if (error?.code === 'auth_unavailable') {
        res.status(503).json({ error: 'Authentication service unavailable' });
        return;
      }
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    if (!user?.id) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    if (!ownerId || user.id.toLowerCase() !== ownerId) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    req.user = { id: user.id };
    next();
  };
}
