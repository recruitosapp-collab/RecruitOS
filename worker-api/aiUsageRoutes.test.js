import test from 'node:test';
import assert from 'node:assert/strict';
import { handleAiUsageRoute } from './aiUsageRoutes.js';

const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
const user = { id: 'user-1', name: 'Owner', email: 'owner@example.test', roleId: 'owner', isOwner: true, active: true };
const roles = [{ id: 'owner', name: 'Agency Owner', modules: ['AI Assistant'] }];
const generationId = 'f1c5e3d0-5b2a-4d4e-8f10-112233445566';
const token = 'durable-session-token';

function request(body, headers = {}) {
  return new Request('https://recruitos.test/api/ai/usage', {
    method: 'POST',
    headers: { Cookie: 'recruitos_session=' + token, Origin: 'https://recruitos.test', 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

function harness({ actor = user, settings = { billing: { planId: 'free', enforcementEnabled: true } }, result = { duplicate: false, entry: { id: 'ledger-1', type: 'usage', bucket: 'included', creditsDelta: -1, month: '2026-11', task: 'cv', idempotencyKey: 'ai-generation:' + generationId, createdAt: '2026-11-25T00:00:00.000Z' } } } = {}) {
  const writes = [];
  const calls = [];
  const stores = {
    async readStore(key) { return key === 'users' ? [actor] : key === 'roles' ? roles : key === 'settings' ? settings : []; },
    async writeStore(key, value) { writes.push({ key, value }); },
    async recordAiCreditUsage(input) { calls.push(input); return result; },
    async readAiCreditLedger() { return result.entry ? [result.entry] : []; },
  };
  const sessions = { async get(value) { assert.equal(value, token); return { userId: actor.id, expiresAt: Date.now() + 60_000 }; }, async revoke() {} };
  return { stores, sessions, writes, calls };
}

test('records successful local Ollama usage through the atomic tenant credit RPC', async () => {
  const h = harness();
  const response = await handleAiUsageRoute(request({ task: 'cv', generationId }), {
    ...h, now: () => Date.parse('2026-11-25T00:00:00.000Z'),
  });
  assert.equal(response.status, 201);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.entry.creditsDelta, -1);
  assert.equal(h.calls[0].task, 'cv');
  assert.equal(h.calls[0].generationId, generationId);
  assert.equal(h.calls[0].includedCredits, 50);
  assert.equal(h.calls[0].enforcementEnabled, true);
  assert.equal(h.writes[0].key, 'audit-events');
});

test('rejects unauthorized users and malformed generation identifiers', async () => {
  const denied = harness({ actor: { ...user, isOwner: false, roleId: 'viewer' } });
  const deniedResponse = await handleAiUsageRoute(request({ task: 'cv', generationId }), denied);
  assert.equal(deniedResponse.status, 403);
  const invalid = harness();
  const invalidResponse = await handleAiUsageRoute(request({ task: 'cv', generationId: 'not-a-uuid' }), invalid);
  assert.equal(invalidResponse.status, 400);
  assert.equal(invalid.calls.length, 0);
});

test('returns exhausted credit response and preserves idempotent duplicate status', async () => {
  const exhausted = harness({ result: { blocked: true } });
  const blocked = await handleAiUsageRoute(request({ task: 'cv', generationId }), exhausted);
  assert.equal(blocked.status, 429);
  const duplicate = harness({ result: { duplicate: true, entry: { id: 'ledger-1', type: 'usage', bucket: 'included', creditsDelta: -1, month: '2026-11', task: 'cv', idempotencyKey: 'ai-generation:' + generationId, createdAt: '2026-11-25T00:00:00.000Z' } } });
  const response = await handleAiUsageRoute(request({ task: 'cv', generationId }), {
    ...duplicate, now: () => Date.parse('2026-11-25T00:00:00.000Z'),
  });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).duplicate, true);
});

test('falls back to legacy API before user data has migrated and blocks cross-origin requests', async () => {
  const h = harness();
  h.stores.readStore = async () => null;
  assert.equal(await handleAiUsageRoute(request({ task: 'cv', generationId }), h), null);
  const blocked = await handleAiUsageRoute(request({ task: 'cv', generationId }, { Origin: 'https://attacker.example' }), harness());
  assert.equal(blocked.status, 403);
});


test('preserves explicit unlimited AI credits for Enterprise on the Worker usage route', async () => {
  const h = harness({ settings: { billing: { planId: 'enterprise', enforcementEnabled: true } } })
  const response = await handleAiUsageRoute(request({ task: 'cv', generationId }), {
    ...h, now: () => Date.parse('2026-11-25T00:00:00.000Z'),
  })
  assert.equal(response.status, 201)
  assert.equal(h.calls[0].includedCredits, null)
  assert.equal(h.calls[0].enforcementEnabled, true)
})

test('rejects malformed AI credit entitlements instead of coercing them to zero or unlimited', async () => {
  const h = harness({ settings: { billing: { planId: 'free', entitlementOverrides: { includedAiCredits: 'unlimited' }, enforcementEnabled: true } } })
  const response = await handleAiUsageRoute(request({ task: 'cv', generationId }), h)
  assert.equal(response.status, 503)
  assert.equal(h.calls.length, 0)
})
