import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../worker-route-method-smoke-preview.js';

test('route-method smoke harness reports all route and fallback checks passing', async () => {
  const response = await worker.fetch(new Request('https://preview.recruitos-app.workers.dev/__smoke'));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.runtime, 'cloudflare-workers');
  assert.equal(body.status, 'ok');
  assert.equal(body.passed, 8);
  assert.equal(body.failed, 0);
  assert.equal(body.upstreamCalls, 0);
  assert.ok(body.scenarios.every((scenario) => scenario.upstreamCalls === 0));
});

test('route-method smoke harness is GET-only', async () => {
  const response = await worker.fetch(new Request('https://preview.recruitos-app.workers.dev/__smoke', { method: 'POST' }));
  assert.equal(response.status, 405);
  assert.equal(response.headers.get('allow'), 'GET');
});

test('scheduled handler runs the same route-method smoke without upstream access', async () => {
  const originalLog = console.log;
  let logged = '';
  console.log = (...values) => { logged = values.join(' '); };
  try {
    const result = await worker.scheduled({ cron: '* * * * *', scheduledTime: Date.now() }, {}, {});
    assert.equal(result.passed, 8);
    assert.equal(result.failed, 0);
    assert.equal(result.upstreamCalls, 0);
    assert.match(logged, /RECRUITOS_ROUTE_METHOD_SMOKE/);
  } finally {
    console.log = originalLog;
  }
});
