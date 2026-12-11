import assert from 'node:assert/strict';
import test from 'node:test';
import { downloadMeasurementCsv, measurementExportPath } from './api.js';

function installDownloadMocks(fetchImpl) {
  const original = {
    fetch: globalThis.fetch,
    document: globalThis.document,
    createObjectURL: URL.createObjectURL,
    revokeObjectURL: URL.revokeObjectURL,
  };
  const clicks = [];
  globalThis.fetch = fetchImpl;
  globalThis.document = {
    body: {
      appendChild() {},
    },
    createElement() {
      return {
        href: '',
        download: '',
        click() {
          clicks.push({ href: this.href, download: this.download });
        },
        remove() {},
      };
    },
  };
  URL.createObjectURL = () => 'blob:export';
  URL.revokeObjectURL = () => {};
  return {
    clicks,
    restore() {
      globalThis.fetch = original.fetch;
      globalThis.document = original.document;
      URL.createObjectURL = original.createObjectURL;
      URL.revokeObjectURL = original.revokeObjectURL;
    },
  };
}

test('builds an export URL from the current controls', () => {
  const path = measurementExportPath({
    nodeIds: ['sensor-01', 'central-01'],
    from: '2026-12-11T18:00:00.000Z',
    to: '2026-12-11T19:00:00.000Z',
  });
  const params = new URLSearchParams(path.split('?')[1]);
  assert.equal(path.startsWith('/measurements/export?'), true);
  assert.deepEqual(params.getAll('nodes'), ['sensor-01', 'central-01']);
  assert.equal(params.get('from'), '2026-12-11T18:00:00.000Z');
  assert.equal(params.get('to'), '2026-12-11T19:00:00.000Z');
});

test('downloads a successful CSV using the server filename', async () => {
  const csv = 'timestamp,node_id,temperature,humidity,pressure,battery_mv\n2026-12-11T18:00:00.000000Z,sensor-01,20.48,49.62,1015.08,4170\n';
  let requested = 0;
  const mocks = installDownloadMocks(async (url) => {
    requested += 1;
    assert.match(url, /nodes=sensor-01/);
    return new Response(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="weainfo-sensor-01-all-times.csv"',
      },
    });
  });
  try {
    const result = await downloadMeasurementCsv({ nodeIds: ['sensor-01'], from: null, to: null });
    assert.equal(result.filename, 'weainfo-sensor-01-all-times.csv');
    assert.equal(requested, 1);
    assert.equal(mocks.clicks.length, 1);
    assert.equal(mocks.clicks[0].download, 'weainfo-sensor-01-all-times.csv');
  } finally {
    mocks.restore();
  }
});

test('does not download when the range is empty or the network fails', async () => {
  const empty = installDownloadMocks(async () => new Response(
    JSON.stringify({ error: 'No measurements match the selected filters.' }),
    { status: 404, headers: { 'Content-Type': 'application/json' } },
  ));
  try {
    await assert.rejects(
      () => downloadMeasurementCsv({ nodeIds: ['sensor-01'], from: null, to: null }),
      /No measurements match the selected filters/,
    );
    assert.equal(empty.clicks.length, 0);
  } finally {
    empty.restore();
  }

  const offline = installDownloadMocks(async () => {
    throw new TypeError('Failed to fetch');
  });
  try {
    await assert.rejects(
      () => downloadMeasurementCsv({ nodeIds: ['sensor-01'], from: null, to: null }),
      /Cannot reach the backend/,
    );
    assert.equal(offline.clicks.length, 0);
  } finally {
    offline.restore();
  }

  const broken = installDownloadMocks(async () => new Response('Bad Gateway', { status: 502 }));
  try {
    await assert.rejects(
      () => downloadMeasurementCsv({ nodeIds: ['sensor-01'], from: null, to: null }),
      /Cannot reach the backend/,
    );
    assert.equal(broken.clicks.length, 0);
  } finally {
    broken.restore();
  }
});
