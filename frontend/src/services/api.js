async function request(path, { signal } = {}) {
  let response;
  try {
    response = await fetch(`/api${path}`, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal,
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    const error = new Error('Cannot reach the backend.');
    error.cause = err;
    throw error;
  }

  if (response.status === 204) return null;

  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      const error = new Error(
        response.ok
          ? 'The backend returned an invalid response.'
          : 'Cannot reach the backend.',
      );
      error.status = response.status;
      throw error;
    }
  }

  if (!response.ok) {
    const fallback = response.status >= 500
      ? 'Cannot reach the backend.'
      : `Request failed (${response.status}).`;
    const error = new Error(data?.error || fallback);
    error.status = response.status;
    throw error;
  }

  return data;
}

export function getNodes({ signal } = {}) {
  return request('/nodes', { signal });
}

export function getLatest(nodeId, { signal } = {}) {
  return request(`/nodes/${encodeURIComponent(nodeId)}/latest`, { signal });
}

export function getMeasurements(nodeId, { limit = 50, cursor, from, to, signal } = {}) {
  const params = new URLSearchParams();
  params.set('limit', String(limit));
  if (cursor) params.set('cursor', cursor);
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  return request(`/nodes/${encodeURIComponent(nodeId)}/measurements?${params.toString()}`, { signal });
}
