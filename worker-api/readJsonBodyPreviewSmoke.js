import { readJsonObject } from './readJsonBody.js';

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function runSmoke() {
  const results = [];
  async function check(name, run) {
    try {
      await run();
      results.push({ name, ok: true });
    } catch (error) {
      results.push({ name, ok: false, error: String(error?.message || error).slice(0, 180) });
    }
  }

  const url = 'https://smoke.recruitos.test/api';
  await check('valid-object', async () => {
    const result = await readJsonObject(new Request(url, { method: 'POST', body: '{"ok":true}' }), 32);
    assert(result.value?.ok === true, 'valid object was not parsed');
  });
  await check('empty-body', async () => {
    const result = await readJsonObject(new Request(url), 16);
    assert(result.value && Object.keys(result.value).length === 0, 'empty body did not normalize');
  });
  await check('invalid-json', async () => {
    const result = await readJsonObject(new Request(url, { method: 'POST', body: '{' }), 16);
    assert(result.status === 400, 'malformed JSON was not rejected');
  });
  await check('non-object-json', async () => {
    const result = await readJsonObject(new Request(url, { method: 'POST', body: '[]' }), 16);
    assert(result.status === 400, 'array JSON was not rejected');
  });
  await check('invalid-utf8', async () => {
    const result = await readJsonObject(new Request(url, { method: 'POST', body: new Uint8Array([255, 254]) }), 16);
    assert(result.status === 400, 'invalid UTF-8 was not rejected');
  });
  await check('declared-length-short-circuit', async () => {
    let reads = 0;
    const result = await readJsonObject({
      headers: new Headers({ 'content-length': '100' }),
      body: { getReader() { reads += 1; throw new Error('must not read'); }, cancel: async () => {} },
    }, 16);
    assert(result.status === 413 && reads === 0, 'declared size was not rejected before reading');
  });
  await check('malformed-content-length', async () => {
    let reads = 0;
    const result = await readJsonObject({
      headers: new Headers({ 'content-length': '1e6' }),
      body: { getReader() { reads += 1; throw new Error('must not read'); }, cancel: async () => {} },
    }, 16);
    assert(result.status === 400 && reads === 0, 'malformed Content-Length was not rejected');
  });
  await check('stream-cancel-on-overflow', async () => {
    let cancelled = false;
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"a":"12345"}'));
        controller.enqueue(new TextEncoder().encode('{"b":"more"}'));
      },
      cancel() { cancelled = true; },
    });
    const result = await readJsonObject(new Request(url, { method: 'POST', body: stream }), 8);
    assert(result.status === 413 && cancelled, 'oversized stream was not cancelled');
  });
  await check('utf8-byte-accounting', async () => {
    const body = JSON.stringify({ value: '😀' });
    const limit = body.length;
    assert(new TextEncoder().encode(body).byteLength > limit, 'fixture is not multibyte');
    const result = await readJsonObject(new Request(url, { method: 'POST', body }), limit);
    assert(result.status === 413, 'UTF-8 byte limit was not enforced');
  });
  await check('exact-limit', async () => {
    const body = '{"ok":true}';
    const limit = new TextEncoder().encode(body).byteLength;
    const result = await readJsonObject(new Request(url, { method: 'POST', body }), limit);
    assert(result.value?.ok === true, 'exact limit should be accepted');
  });

  return {
    suite: 'RECRUITOS_BODY_GUARD_SMOKE',
    passed: results.filter((item) => item.ok).length,
    total: results.length,
    results,
  };
}

export default {
  async fetch(request) {
    if (new URL(request.url).pathname !== '/__smoke') {
      return Response.json({ error: 'Not found.' }, { status: 404 });
    }
    const result = await runSmoke();
    return Response.json(result, {
      status: result.passed === result.total ? 200 : 500,
      headers: { 'Cache-Control': 'no-store' },
    });
  },
  async scheduled() {
    const result = await runSmoke();
    console.log('RECRUITOS_BODY_GUARD_SMOKE', JSON.stringify(result));
  },
};
