import test from 'node:test';
import assert from 'node:assert/strict';
import { readRawBody } from './readBillingBody.js';

const url = 'https://recruitos.test/api/billing/cashfree/webhook';

test('preserves exact UTF-8 bytes across streamed chunk boundaries', async () => {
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

test('rejects an oversized Content-Length before reading the stream', async () => {
  let reads = 0;
  const result = await readRawBody({
    headers: new Headers({ 'content-length': '100' }),
    body: { getReader() { reads += 1; throw new Error('must not read'); }, cancel: async () => {} },
  }, 16);
  assert.equal(result.status, 413);
  assert.equal(reads, 0);
});

test('rejects malformed Content-Length and cancels before consuming', async () => {
  let reads = 0;
  let cancelled = false;
  const result = await readRawBody({
    headers: new Headers({ 'content-length': '1.5' }),
    body: { getReader() { reads += 1; throw new Error('must not read'); }, cancel: async () => { cancelled = true; } },
  }, 64);
  assert.equal(result.status, 400);
  assert.equal(reads, 0);
  assert.equal(cancelled, true);
});

test('cancels the stream immediately when the raw-byte limit is exceeded', async () => {
  let cancelled = false;
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(8));
      controller.enqueue(new Uint8Array(8));
    },
    cancel() { cancelled = true; },
  });
  const result = await readRawBody(new Request(url, { method: 'POST', body: stream, duplex: 'half' }), 8);
  assert.equal(result.status, 413);
  assert.equal(cancelled, true);
});

test('returns an empty byte array for a bodyless request', async () => {
  const result = await readRawBody(new Request(url), 8);
  assert.deepEqual(result.bytes, new Uint8Array(0));
});


test('rejects non-byte stream chunks and cancels the reader', async () => {
  let cancelled = false;
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new ArrayBuffer(4));
    },
    cancel() { cancelled = true; },
  });
  const result = await readRawBody(new Request(url, { method: 'POST', body: stream, duplex: 'half' }), 16);
  assert.equal(result.status, 400);
  assert.equal(cancelled, true);
});

test('releases the reader lock when a stream errors during read', async () => {
  const stream = new ReadableStream({
    start(controller) {
      controller.error(new Error('synthetic stream failure'));
    },
  });
  const result = await readRawBody(new Request(url, { method: 'POST', body: stream, duplex: 'half' }), 16);
  assert.equal(result.status, 400);
  assert.equal(stream.locked, false);
});

test('rejects unsafe Content-Length integers before acquiring a reader', async () => {
  let reads = 0;
  let cancelled = false;
  const result = await readRawBody({
    headers: new Headers({ 'content-length': '9007199254740992' }),
    body: {
      getReader() { reads += 1; throw new Error('must not read'); },
      cancel: async () => { cancelled = true; },
    },
  }, 16);
  assert.equal(result.status, 413);
  assert.equal(reads, 0);
  assert.equal(cancelled, true);
});

test('accepts a streamed body exactly at the byte limit', async () => {
  const expected = new Uint8Array(16).fill(7);
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(expected);
      controller.close();
    },
  });
  const result = await readRawBody(new Request(url, { method: 'POST', body: stream, duplex: 'half' }), 16);
  assert.deepEqual(result.bytes, expected);
});


test('accepts the full 300,000-byte AI generation request budget', async () => {
  const expected = new Uint8Array(300_000).fill(65);
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(expected.slice(0, 150_000));
      controller.enqueue(expected.slice(150_000));
      controller.close();
    },
  });
  const result = await readRawBody(new Request(url, { method: 'POST', body: stream, duplex: 'half' }), 300_000);
  assert.equal(result.bytes.byteLength, 300_000);
  assert.deepEqual(result.bytes, expected);
});

test('rejects the first byte beyond the 300,000-byte AI generation budget', async () => {
  let cancelled = false;
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(200_000));
      controller.enqueue(new Uint8Array(100_001));
    },
    cancel() { cancelled = true; },
  });
  const result = await readRawBody(new Request(url, { method: 'POST', body: stream, duplex: 'half' }), 300_000);
  assert.equal(result.status, 413);
  assert.equal(cancelled, true);
});
