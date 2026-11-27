import test from 'node:test';
import assert from 'node:assert/strict';
import { createAiCreditReservationRepository } from './aiCreditRepository.js';

const tenant = 'f1c5e3d0-5b2a-4d4e-8f10-112233445566';
const actor = 'owner-1';
const grant = '323e4567-e89b-42d3-a456-426614174000';
const expiry = '2026-12-31T00:00:00.000Z';
const base = { supabaseUrl: 'https://example.supabase.co', serviceRoleKey: 'fake-service-role-secret', tenantId: tenant };
function create(fetchImpl) { return createAiCreditReservationRepository({ ...base, fetchImpl }); }

test('admin grant RPC is tenant-bound and returns only bounded metadata', async () => {
  let captured;
  const repository = create(async (url, init) => {
    captured = { url: String(url), body: JSON.parse(init.body) };
    return Response.json({ allowed: true, duplicate: false, status: 'granted', grantEntryId: grant, credits: 25, expiresAt: expiry });
  });
  const result = await repository.grantAdmin({ actorId: actor, credits: 25, reason: 'Approved allowance', idempotencyKey: 'admin-credit-0001', expiresAt: expiry });
  assert.equal(captured.url.endsWith('/recruitos_ai_credit_grant_admin'), true);
  assert.equal(captured.body.p_tenant_id, tenant);
  assert.equal(captured.body.p_actor_id, actor);
  assert.equal(captured.body.p_credits, 25);
  assert.equal(result.grantEntryId, grant);
  assert.equal(JSON.stringify(result).includes('fake-service-role-secret'), false);
});
test('admin grant validates expiry, reason and amount before RPC', async () => {
  let calls = 0;
  const repository = create(async () => { calls += 1; return Response.json({}); });
  await assert.rejects(repository.grantAdmin({ actorId: actor, credits: 0, reason: 'No', idempotencyKey: 'admin-credit-0001', expiresAt: expiry }));
  await assert.rejects(repository.grantAdmin({ actorId: actor, credits: 1, reason: 'Valid reason', idempotencyKey: 'admin-credit-0001', expiresAt: 'not-a-date' }));
  assert.equal(calls, 0);
});
test('admin revocation RPC is tenant-bound to a specific grant lot', async () => {
  let captured;
  const repository = create(async (url, init) => {
    captured = { url: String(url), body: JSON.parse(init.body) };
    return Response.json({ allowed: true, duplicate: false, status: 'revoked', grantEntryId: grant, credits: 5 });
  });
  const result = await repository.revokeAdmin({ actorId: actor, grantEntryId: grant, credits: 5, reason: 'Correct an unused grant', idempotencyKey: 'admin-revoke-0001' });
  assert.equal(captured.url.endsWith('/recruitos_ai_credit_revoke_admin'), true);
  assert.equal(captured.body.p_tenant_id, tenant);
  assert.equal(captured.body.p_grant_entry_id, grant);
  assert.equal(result.credits, 5);
});
test('admin revocation rejects a mismatched grant identity from the RPC', async () => {
  const repository = create(async () => Response.json({ allowed: true, duplicate: false, status: 'revoked', grantEntryId: '423e4567-e89b-42d3-a456-426614174000', credits: 5 }));
  await assert.rejects(repository.revokeAdmin({ actorId: actor, grantEntryId: grant, credits: 5, reason: 'Correct an unused grant', idempotencyKey: 'admin-revoke-0001' }));
});
test('admin adjustment RPC failures never echo response bodies', async () => {
  const repository = create(async () => new Response('private service-role details', { status: 500 }));
  await assert.rejects(repository.grantAdmin({ actorId: actor, credits: 1, reason: 'Valid reason', idempotencyKey: 'admin-credit-0001', expiresAt: expiry }), (error) => {
    assert.doesNotMatch(error.message, /private service-role details|fake-service-role-secret/);
    return true;
  });
});
