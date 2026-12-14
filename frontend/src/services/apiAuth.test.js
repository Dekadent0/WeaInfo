import assert from 'node:assert/strict';
import test from 'node:test';
import { downloadMeasurementCsv, getNodes, setAccessTokenProvider, setAuthFailureHandler } from './api.js';

function restore(originalFetch) {
  globalThis.fetch = originalFetch;
  setAccessTokenProvider(null);
  setAuthFailureHandler(null);
}

test('attaches the bearer token and does not retry an unauthorized request', async () => {
  const originalFetch = globalThis.fetch;
  const failures = [];
  let calls = 0;
  setAccessTokenProvider(async () => 'access-token');
  setAuthFailureHandler((status) => failures.push(status));
  globalThis.fetch = async (_url, options) => {
    calls += 1;
    assert.equal(options.headers.Authorization, 'Bearer access-token');
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  };
  try {
    await assert.rejects(() => getNodes(), /Unauthorized/);
    assert.equal(calls, 1);
    assert.deepEqual(failures, [401]);
  } finally {
    restore(originalFetch);
  }
});

test('reports access denied once and still sends the token with CSV export', async () => {
  const originalFetch = globalThis.fetch;
  const originalDocument = globalThis.document;
  const failures = [];
  let calls = 0;
  setAccessTokenProvider(async () => 'access-token');
  setAuthFailureHandler((status) => failures.push(status));
  globalThis.document = {
    body: { appendChild() {} },
    createElement() {
      return { href: '', download: '', click() {}, remove() {} };
    },
  };
  globalThis.fetch = async (_url, options) => {
    calls += 1;
    assert.equal(options.headers.Authorization, 'Bearer access-token');
    return new Response(JSON.stringify({ error: 'Access denied' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json' },
    });
  };
  try {
    await assert.rejects(
      () => downloadMeasurementCsv({ nodeIds: ['sensor-01'], from: null, to: null }),
      /Access denied/,
    );
    assert.equal(calls, 1);
    assert.deepEqual(failures, [403]);
  } finally {
    globalThis.document = originalDocument;
    restore(originalFetch);
  }
});
