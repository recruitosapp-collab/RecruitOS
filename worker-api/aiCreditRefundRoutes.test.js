import test from 'node:test';
import assert from 'node:assert/strict';
import { handleAiCreditRefundRoute } from './aiCreditRefundRoutes.js';

const actor = { id: 'owner-1', active: true, isOwner: true };
const sessions = { get: async () => ({ userId: actor.id, expiresAt: Date.now() + 60000 }) };
const stores = { readStore: async () => [actor] };
const path = 'https://api.example.test/api/billing/ai-credits/refund';
const body = {
  confirm: 'REFUND_AI_CREDIT',
  generationId: '123e4567-e89b-42d3-a456-426614174000',
  reason: 'Provider returned an unusable result',
  idempotencyKey: 'refund-0001',
};
function request(payload = body, headers = {}) {
  return new Request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', origin: 'https://api.example.test', cookie: 'recruitos_session=session', ...headers },
    body: JSON.stringify(payload),
  });
}

test('refund route is owner-only and requires explicit confirmation', async () => {
  const nonOwner = { readStore: async () => [{ ...actor, isOwner: false }] };
  const forbidden = await handleAiCreditRefundRoute(request(), { sessions, stores: nonOwner, credits: { refund: async () => ({ allowed: true }) } });
  assert.equal(forbidden.status, 403);
  const noConfirm = await handleAiCreditRefundRoute(request({ ...body, confirm: '' }), { sessions, stores, credits: { refund: async () => ({ allowed: true }) } });
  assert.equal(noConfirm.status, 400);
});

test('refund route requires matching idempotency key and valid generation identity', async () => {
  const mismatch = await handleAiCreditRefundRoute(request(body, { 'Idempotency-Key': 'refund-0002' }), { sessions, stores, credits: { refund: async () => ({ allowed: true }) } });
  assert.equal(mismatch.status, 400);
  const invalid = await handleAiCreditRefundRoute(request({ ...body, generationId: 'not-a-uuid' }), { sessions, stores, credits: { refund: async () => ({ allowed: true }) } });
  assert.equal(invalid.status, 400);
});

test('refund uses tenant-bound repository and returns no ledger internals', async () => {
  let captured;
  const response = await handleAiCreditRefundRoute(request(), {
    sessions, stores,
    credits: { refund: async (input) => { captured = input; return { allowed: true, duplicate: false, status: 'refunded', entry: { secret: 'not-returned' } }; } },
  });
  assert.equal(response.status, 200);
  assert.deepEqual(captured, {
    generationId: body.generationId, actorId: actor.id, reason: body.reason, idempotencyKey: body.idempotencyKey,
  });
  const result = await response.json();
  assert.deepEqual(result, { ok: true, duplicate: false, status: 'refunded' });
});

test('refund denial and repository uncertainty fail closed', async () => {
  const denied = await handleAiCreditRefundRoute(request(), { sessions, stores, credits: { refund: async () => ({ allowed: false, status: 'not_owner' }) } });
  assert.equal(denied.status, 409);
  const unavailable = await handleAiCreditRefundRoute(request(), { sessions, stores, credits: { refund: async () => { throw new Error('rpc unavailable'); } } });
  assert.equal(unavailable.status, 503);
});

test('refund route requires an explicit same-origin Origin header', async () => {
  let calls = 0;
  const missingOrigin = new Request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', cookie: 'recruitos_session=session' },
    body: JSON.stringify(body),
  });
  const response = await handleAiCreditRefundRoute(missingOrigin, {
    sessions, stores, credits: { refund: async () => { calls += 1; return { allowed: true }; } },
  });
  assert.equal(response.status, 403);
  assert.equal(calls, 0);
});

test('refund rejects invalid UTF-8 before invoking the durable refund RPC', async () => {
  let calls = 0;
  const invalidUtf8 = new Request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', origin: 'https://api.example.test', cookie: 'recruitos_session=session' },
    body: new Uint8Array([0x7b, 0xff, 0x7d]),
  });
  const response = await handleAiCreditRefundRoute(invalidUtf8, {
    sessions, stores, credits: { refund: async () => { calls += 1; return { allowed: true }; } },
  });
  assert.equal(response.status, 400);
  assert.equal(calls, 0);
});

test('refund route rejects cross-origin requests', async () => {
  const response = await handleAiCreditRefundRoute(request(body, { origin: 'https://evil.example.test' }), {
    sessions, stores, credits: { refund: async () => ({ allowed: true }) },
  });
  assert.equal(response.status, 403);
});


test('refund rejects a declared oversized body before invoking the repository', async () => {
  let calls = 0;
  const oversized = new Request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', origin: 'https://api.example.test', cookie: 'recruitos_session=session', 'Content-Length': '9000' },
    body: '{}',
  });
  const response = await handleAiCreditRefundRoute(oversized, {
    sessions, stores, credits: { refund: async () => { calls += 1; return { allowed: true }; } },
  });
  assert.equal(response.status, 413);
  assert.equal(calls, 0);
});

test('refund enforces the streaming byte limit when content length is absent or understated', async () => {
  let calls = 0;
  const oversized = request({ ...body, reason: 'x'.repeat(9000) });
  const response = await handleAiCreditRefundRoute(oversized, {
    sessions, stores, credits: { refund: async () => { calls += 1; return { allowed: true }; } },
  });
  assert.equal(response.status, 413);
  assert.equal(calls, 0);
});
