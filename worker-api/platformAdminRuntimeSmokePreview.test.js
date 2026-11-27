import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './platformAdminRuntimeSmokePreview.js';

test('isolated Platform Admin smoke endpoint exercises every contract case', async () => {
  const response = await worker.fetch(new Request('https://recruitos-runtime-smoke.invalid/__smoke'));
  assert.equal(response.status, 200);
  const report = await response.json();
  assert.equal(report.runtime, 'cloudflare-workers');
  assert.equal(report.passed, 13);
  assert.equal(report.total, 13);
  assert.ok(report.cases.every((item) => item.passed), 'all smoke cases must pass');
});

test('smoke preview exposes no non-GET diagnostic route', async () => {
  const response = await worker.fetch(new Request('https://recruitos-runtime-smoke.invalid/__smoke', { method: 'POST' }));
  assert.equal(response.status, 404);
});

test('scheduled smoke handler completes the same contract suite', async () => {
  await worker.scheduled();
});
