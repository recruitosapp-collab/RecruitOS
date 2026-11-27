import test from 'node:test';
import assert from 'node:assert/strict';
import { readJsonObject, readRawBody } from './readJsonBody.js';

const url = 'https://recruitos.test/api/test';

function request(body, headers = {}) {
  return new Request(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body,
  });
}

test('reads a valid JSON object within the byte limit', async () => {
  const response = await readJsonObject(request('{"name":"RecruitOS"}'), 64);
  assert.deepEqual(response, { value: { name: 'RecruitOS' } });
});

test('treats an absent or empty body as an empty object', async () => {
  assert.deepEqual(await readJsonObject(new Request(url), 16), { value: {} });
  assert.deepEqual(await readJsonObject(request(''), 16), { value: {} });
});

test('rejects malformed JSON and non-object JSON values', async () => {
  assert.deepEqual(await readJsonObject(request('{'), 16), { error: 'Invalid JSON.', status: 400 });
  assert.deepEqual(await readJsonObject(request('null'), 16), { error: 'JSON body must be an object.', status: 400 });
  assert.deepEqual(await readJsonObject(request('[]'), 16), { error: 'JSON body must be an object.', status: 400 });
});

test('rejects invalid UTF-8 instead of silently replacing invalid bytes', async () => {
  const response = await readJsonObject(request(new Uint8Array([0xff, 0xfe])), 16);
  assert.equal(response.status, 400);
  assert.equal(response.error, 'Invalid JSON.');
});

test('rejects an oversized declared Content-Length before reading the body', async () => {
  let reads = 0;
  const response = await readJsonObject({
    headers: new Headers({ 'content-length': '100' }),
    body: { getReader() { reads += 1; throw new Error('must not read'); }, cancel: async () => {} },
  }, 16);
  assert.equal(response.status, 413);
  assert.equal(reads, 0);
});

test('rejects malformed Content-Length before reading the body', async () => {
  let reads = 0;
  const response = await readJsonObject({
    headers: new Headers({ 'content-length': '1e6' }),
    body: { getReader() { reads += 1; throw new Error('must not read'); }, cancel: async () => {} },
  }, 16);
  assert.equal(response.status, 400);
  assert.equal(reads, 0);
});

test('cancels a streamed body as soon as its UTF-8 byte limit is exceeded', async () => {
  let cancelled = false;
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('{"a":"12345"}'));
      controller.enqueue(new TextEncoder().encode('{"b":"more"}'));
    },
    cancel() { cancelled = true; },
  });
  const response = await readJsonObject(new Request(url, { method: 'POST', body: stream, duplex: 'half' }), 8);
  assert.equal(response.status, 413);
  assert.equal(cancelled, true);
});

test('counts UTF-8 bytes rather than JavaScript string code units', async () => {
  const body = JSON.stringify({ value: '😀' });
  const codeUnits = body.length;
  const bytes = new TextEncoder().encode(body).byteLength;
  assert.ok(bytes > codeUnits);
  const response = await readJsonObject(request(body), codeUnits);
  assert.equal(response.status, 413);
});

test('accepts a body exactly at the configured byte limit', async () => {
  const body = '{"ok":true}';
  const bytes = new TextEncoder().encode(body).byteLength;
  assert.deepEqual(await readJsonObject(request(body), bytes), { value: { ok: true } });
});

test('rejects invalid configured limits', async () => {
  await assert.rejects(readJsonObject(new Request(url), -1), TypeError);
  await assert.rejects(readJsonObject(new Request(url), 1.5), TypeError);
});

test('readRawBody preserves original UTF-8 bytes across chunk boundaries', async () => {
  const expected = new TextEncoder().encode('RecruitOS ₹');
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(expected.slice(0, 8));
      controller.enqueue(expected.slice(8));
      controller.close();
    },
  });
  const result = await readRawBody(new Request(url, { method: 'POST', body: stream, duplex: 'half' }), 64);
  assert.deepEqual(result.bytes, expected);
});

test('readRawBody rejects malformed Content-Length and cancels before consuming', async () => {
  let reads = 0;
  let cancelled = false;
  const result = await readRawBody({
    headers: new Headers({ 'content-length': '1.5' }),
    body: {
      getReader() { reads += 1; throw new Error('must not read'); },
      cancel: async () => { cancelled = true; },
    },
  }, 64);
  assert.equal(result.status, 400);
  assert.equal(reads, 0);
  assert.equal(cancelled, true);
});
