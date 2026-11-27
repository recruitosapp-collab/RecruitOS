import test from 'node:test';
import assert from 'node:assert/strict';
import { handleAiBillingRoute } from './aiBillingRoutes.js';

const owner = { id: 'owner-1', active: true, isOwner: true, roleId: 'owner' };
const roles = [{ id: 'owner', name: 'Agency Owner', modules: ['Settings', 'Invoices'], canEdit: true }];
const snapshot = {
  source: 'durable', snapshotId: '123e4567-e89b-42d3-a456-426614174000',
  planId: 'free', planVersion: '2026-11-v1', includedCredits: 50,
  priorUsageCredits: 0, enforcementEnabled: true, effectiveAt: '2026-11-27T00:00:00Z',
};
function request(path, method = 'GET', body = {}, headers = {}) {
  return new Request('https://recruitos.recruitos-app.workers.dev' + path, {
    method, headers: { Cookie: 'recruitos_session=session-token', 'Content-Type': 'application/json', ...headers },
    ...(method === 'GET' ? {} : { body: JSON.stringify(body) }),
  });
}
function harness(overrides = {}) {
  const calls = [];
  const sessions = { get: async () => ({ userId: 'owner-1', expiresAt: Date.now() + 60_000 }), revoke: async () => {} };
  const stores = { readStore: async (key) => key === 'users' ? [overrides.actor || owner] : key === 'roles' ? (overrides.roles || roles) : null };
  const billing = {
    getAiCreditSnapshot: async () => overrides.snapshot === undefined ? snapshot : overrides.snapshot,
    listLedger: async () => overrides.ledger || { entries: [], totalEntries: 0, summary: { balanceByBucket: { included: 48 }, usageByMonth: { '2026-11': { creditsUsed: 2, byTask: { cv: 2 }, updatedAt: null } } } },
    refundGeneration: async (input) => { calls.push(input); return { allowed: true, duplicate: false, entry: { id: 'refund-1' } }; },
  };
  return { calls, sessions, stores, billing };
}

test('unmatched AI billing routes are not handled', async () => {
  assert.equal(await handleAiBillingRoute(request('/api/billing/subscription'), harness()), null);
});

test('entitlement reads require a durable versioned snapshot', async () => {
  const h = harness({ snapshot: null });
  const response = await handleAiBillingRoute(request('/api/billing/entitlements'), h);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, 'AI_ENTITLEMENT_SNAPSHOT_UNAVAILABLE');
});

test('entitlement and usage reads return durable plan version and reconciled ledger usage', async () => {
  const h = harness();
  const response = await handleAiBillingRoute(request('/api/billing/entitlements'), h);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.deepEqual(body.plan, { id: 'free', version: '2026-11-v1' });
  assert.equal(body.aiCredits.used, 2);
  assert.equal(body.aiCredits.remaining, 48);
  const usage = await handleAiBillingRoute(request('/api/ai/usage'), h);
  assert.equal(usage.status, 200);
  assert.equal((await usage.json()).creditsUsed, 2);
});

test('AI ledger reads are owner-only', async () => {
  const h = harness({ actor: { ...owner, isOwner: false, roleId: 'finance' }, roles: [{ id: 'finance', modules: ['Invoices'], canEdit: true }] });
  const response = await handleAiBillingRoute(request('/api/billing/ai-ledger'), h);
  assert.equal(response.status, 403);
});

test('refund requires owner, exact idempotency key and a reason', async () => {
  const h = harness();
  const generationId = '123e4567-e89b-42d3-a456-426614174000';
  const response = await handleAiBillingRoute(request('/api/billing/ai-ledger/refund', 'POST',
    { generationId, reason: 'Duplicate provider charge' },
    { 'Idempotency-Key': 'ai-generation-refund:' + generationId }), h);
  assert.equal(response.status, 200);
  assert.equal(h.calls[0].generationId, generationId);
  assert.equal(h.calls[0].actorId, owner.id);
});

test('refund is denied to non-owners before persistence', async () => {
  const h = harness({ actor: { ...owner, isOwner: false } });
  const generationId = '123e4567-e89b-42d3-a456-426614174000';
  const response = await handleAiBillingRoute(request('/api/billing/ai-ledger/refund', 'POST',
    { generationId, reason: 'Approved correction' },
    { 'Idempotency-Key': 'ai-generation-refund:' + generationId }), h);
  assert.equal(response.status, 403);
  assert.equal(h.calls.length, 0);
});

test('refund rejects mismatched idempotency key', async () => {
  const h = harness();
  const generationId = '123e4567-e89b-42d3-a456-426614174000';
  const response = await handleAiBillingRoute(request('/api/billing/ai-ledger/refund', 'POST',
    { generationId, reason: 'Approved correction' },
    { 'Idempotency-Key': 'different-key' }), h);
  assert.equal(response.status, 400);
  assert.equal(h.calls.length, 0);
});

test('unsupported AI usage methods fail closed with 405', async () => {
  const h = harness();
  const response = await handleAiBillingRoute(request('/api/ai/usage', 'POST', { credits: 99 }), h);
  assert.equal(response.status, 405);
  assert.equal(h.calls.length, 0);
});
