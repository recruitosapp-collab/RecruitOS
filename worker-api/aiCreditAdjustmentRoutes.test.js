import test from 'node:test';
import assert from 'node:assert/strict';
import { handleAiCreditAdjustmentRoute } from './aiCreditAdjustmentRoutes.js';

const grant = '323e4567-e89b-42d3-a456-426614174000';
const expiresAt = '2026-12-31T00:00:00.000Z';
const now = () => Date.parse('2026-11-28T00:00:00.000Z');

function request(body, headers = {}) {
  return new Request('https://recruitos.test/api/billing/ai-credits/admin-adjustment', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      cookie: 'recruitos_session=session-token',
      origin: 'https://recruitos.test',
      ...headers,
    },
    body: JSON.stringify(body),
  });
}
function dependencies({ owner = true, session = true, grantAdmin, revokeAdmin } = {}) {
  const calls = [];
  return {
    calls,
    sessions: { get: async () => session ? { userId: 'owner-1', expiresAt: now() + 60_000 } : null },
    stores: { readStore: async () => [{ id: 'owner-1', active: true, isOwner: owner }] },
    credits: {
      grantAdmin: async (input) => { calls.push({ action: 'grant', input }); return grantAdmin ? grantAdmin(input) : { allowed: true, duplicate: false, status: 'granted', grantEntryId: grant, credits: input.credits, expiresAt: input.expiresAt }; },
      revokeAdmin: async (input) => { calls.push({ action: 'revoke', input }); return revokeAdmin ? revokeAdmin(input) : { allowed: true, duplicate: false, status: 'revoked', grantEntryId: input.grantEntryId, credits: input.credits }; },
    },
  };
}
const base = { confirm: 'ADJUST_AI_CREDITS', idempotencyKey: 'admin-credit-0001', reason: 'Approved onboarding allowance', credits: 25 };

test('only adjustment routes are handled and legacy GET remains with billing reads', async () => {
  assert.equal(await handleAiCreditAdjustmentRoute(new Request('https://recruitos.test/api/other'), {}), null);
  assert.equal(await handleAiCreditAdjustmentRoute(new Request('https://recruitos.test/api/billing/ai-ledger'), {}), null);
  const response = await handleAiCreditAdjustmentRoute(new Request('https://recruitos.test/api/billing/ai-ledger', { method: 'POST' }), {});
  assert.equal(response.status, 409);
  assert.equal((await response.json()).code, 'AI_CREDIT_ADJUSTMENT_CONTRACT_MIGRATION_REQUIRED');
});
test('requires an authenticated owner before any adjustment RPC', async () => {
  const deps = dependencies({ owner: false });
  const response = await handleAiCreditAdjustmentRoute(request({ ...base, action: 'grant', expiresAt }), { ...deps, now });
  assert.equal(response.status, 403);
  assert.equal(deps.calls.length, 0);
});
test('requires a live session', async () => {
  const deps = dependencies({ session: false });
  const response = await handleAiCreditAdjustmentRoute(request({ ...base, action: 'grant', expiresAt }), { ...deps, now });
  assert.equal(response.status, 401);
  assert.equal(deps.calls.length, 0);
});
test('grants only positive bounded credits with an explicit future expiry', async () => {
  const deps = dependencies();
  const response = await handleAiCreditAdjustmentRoute(request({ ...base, action: 'grant', expiresAt }), { ...deps, now });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.status, 'granted');
  assert.equal(body.grantEntryId, grant);
  assert.equal(deps.calls[0].input.actorId, 'owner-1');
  assert.equal(deps.calls[0].input.credits, 25);
  assert.equal(deps.calls[0].input.expiresAt, expiresAt);
});
test('allows an expired-key retry to reach the durable idempotency check', async () => {
  const deps = dependencies({ grantAdmin: async () => ({ allowed: true, duplicate: true, status: 'granted', grantEntryId: grant, credits: 25, expiresAt: '2026-11-01T00:00:00Z' }) });
  const response = await handleAiCreditAdjustmentRoute(request({ ...base, action: 'grant', expiresAt: '2026-11-01T00:00:00Z' }), { ...deps, now });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.duplicate, true);
  assert.equal(deps.calls.length, 1);
});
test('revokes only through the explicit grant reference and durable repository', async () => {
  const deps = dependencies();
  const response = await handleAiCreditAdjustmentRoute(request({ ...base, action: 'revoke', grantEntryId: grant }), { ...deps, now });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.status, 'revoked');
  assert.equal(deps.calls[0].input.grantEntryId, grant);
});
test('rejects idempotency header/body mismatch', async () => {
  const deps = dependencies();
  const response = await handleAiCreditAdjustmentRoute(request({ ...base, action: 'grant', expiresAt }, { 'idempotency-key': 'different-key-0001' }), { ...deps, now });
  assert.equal(response.status, 400);
  assert.equal(deps.calls.length, 0);
});
test('rejects missing explicit confirmation and invalid amounts', async () => {
  const deps = dependencies();
  const noConfirm = await handleAiCreditAdjustmentRoute(request({ ...base, confirm: '', action: 'grant', expiresAt }), { ...deps, now });
  const invalidAmount = await handleAiCreditAdjustmentRoute(request({ ...base, credits: 0, action: 'grant', expiresAt }), { ...deps, now });
  assert.equal(noConfirm.status, 400);
  assert.equal(invalidAmount.status, 400);
  assert.equal(deps.calls.length, 0);
});
test('rejects cross-origin browser requests', async () => {
  const deps = dependencies();
  const response = await handleAiCreditAdjustmentRoute(request({ ...base, action: 'grant', expiresAt }, { origin: 'https://attacker.test' }), { ...deps, now });
  assert.equal(response.status, 403);
  assert.equal(deps.calls.length, 0);
});
test('does not expose RPC errors or provider details', async () => {
  const deps = dependencies({ grantAdmin: async () => { throw new Error('secret database detail'); } });
  const response = await handleAiCreditAdjustmentRoute(request({ ...base, action: 'grant', expiresAt }), { ...deps, now });
  const body = await response.json();
  assert.equal(response.status, 503);
  assert.doesNotMatch(JSON.stringify(body), /secret database detail/);
});
