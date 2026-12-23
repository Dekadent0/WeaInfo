import { authorizationHeader } from './authGate.js';

let accessTokenProvider = async () => null;
let authFailureHandler = () => {};

export function setAccessTokenProvider(provider) {
  accessTokenProvider = typeof provider === 'function' ? provider : async () => null;
}

export function setAuthFailureHandler(handler) {
  authFailureHandler = typeof handler === 'function' ? handler : () => {};
}

async function authHeaders(headers) {
  let token = null;
  try {
    token = await accessTokenProvider();
  } catch {
    token = null;
  }
  return { ...headers, ...authorizationHeader(token) };
}

function noteAuthStatus(status) {
  if (status === 401 || status === 403) authFailureHandler(status);
}

async function request(path, { signal, method = 'GET', body } = {}) {
  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: await authHeaders({
        Accept: 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      }),
      body: body === undefined ? undefined : JSON.stringify(body),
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
    noteAuthStatus(response.status);
    const fallback = response.status >= 500
      ? 'Cannot reach the backend.'
      : `Request failed (${response.status}).`;
    const error = new Error(data?.error || fallback);
    error.status = response.status;
    throw error;
  }

  return data;
}

export function getAccess({ signal } = {}) {
  return request('/access', { signal });
}

export function getNodes({ signal } = {}) {
  return request('/nodes', { signal });
}

export function getNode(nodeId, { signal } = {}) {
  return request(`/nodes/${encodeURIComponent(nodeId)}`, { signal });
}

export function createNode(body) {
  return request('/nodes', { method: 'POST', body });
}

export function updateNode(nodeId, body) {
  return request(`/nodes/${encodeURIComponent(nodeId)}`, { method: 'PATCH', body });
}

export function deleteNode(nodeId) {
  return request(`/nodes/${encodeURIComponent(nodeId)}`, { method: 'DELETE' });
}

export function getNodeConfig(nodeId, { signal } = {}) {
  return request(`/nodes/${encodeURIComponent(nodeId)}/config`, { signal });
}

export function updateNodeConfig(nodeId, { samplingIntervalSec, samplingMode }) {
  return request(`/nodes/${encodeURIComponent(nodeId)}/config`, {
    method: 'PATCH',
    body: { samplingIntervalSec, samplingMode },
  });
}

export function getLatest(nodeId, { signal } = {}) {
  return request(`/nodes/${encodeURIComponent(nodeId)}/latest`, { signal });
}

export function getChart({ nodeIds, metric, range, signal }) {
  const params = new URLSearchParams();
  params.set('nodeIds', nodeIds.join(','));
  params.set('metric', metric);
  params.set('range', range);
  return request(`/measurements/chart?${params.toString()}`, { signal });
}

export function getMeasurements(nodeId, { limit = 50, cursor, from, to, signal } = {}) {
  const params = new URLSearchParams();
  params.set('limit', String(limit));
  if (cursor) params.set('cursor', cursor);
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  return request(`/nodes/${encodeURIComponent(nodeId)}/measurements?${params.toString()}`, { signal });
}

export function measurementExportPath({ nodeIds, from, to }) {
  const params = new URLSearchParams();
  for (const id of nodeIds) params.append('nodes', id);
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  return `/measurements/export?${params.toString()}`;
}

function filenameFromDisposition(header) {
  const match = /filename="([^"]+)"/.exec(header || '');
  return match?.[1] || 'weainfo-measurements.csv';
}

export async function downloadMeasurementCsv({ nodeIds, from, to }) {
  let response;
  try {
    response = await fetch(`/api${measurementExportPath({ nodeIds, from, to })}`, {
      headers: await authHeaders({ Accept: 'text/csv, application/json' }),
      cache: 'no-store',
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    const error = new Error('Cannot reach the backend.');
    error.cause = err;
    throw error;
  }

  const contentType = response.headers.get('Content-Type') || '';
  if (!response.ok || !contentType.includes('text/csv')) {
    noteAuthStatus(response.status);
    const text = await response.text();
    let message = response.status >= 500
      ? 'Cannot reach the backend.'
      : 'The export failed.';
    if (text) {
      try {
        const data = JSON.parse(text);
        if (typeof data?.error === 'string' && data.error) message = data.error;
      } catch {
        if (response.status >= 500) message = 'Cannot reach the backend.';
      }
    }
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }

  const blob = await response.blob();
  const filename = filenameFromDisposition(response.headers.get('Content-Disposition'));
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  return { filename };
}
