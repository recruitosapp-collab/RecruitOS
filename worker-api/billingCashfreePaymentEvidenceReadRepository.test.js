import test from 'node:test';
import assert from 'node:assert/strict';
import { createBillingRegistryRepository } from './billingRegistryRepository.js';

const tenantId = '11111111-1111-4111-8111-111111111111';
const actorId = '22222222-2222-4222-8222-222222222222';

function repository(fetchImpl) {
  return createBillingRegistryRepository({
    supabaseUrl: 'https://recruitos-test.supabase.co',
    serviceRoleKey: 'test-only-service-role-key',
    tenantId,
    fetchImpl,
  });
}

test('Cashfree payment evidence read binds the configured tenant, current actor and bounded limit', async () => {
  let captured;
  const repo = repository(async (url, init) => {
    captured = { url, init, body: JSON.parse(init.body) };
    return Response.json({ events: [{ amountPaise: 176900, currency: 'INR' }], truncated: true });
  });
  const result = await repo.listCashfreePaymentEvidence({ actorId, limit: 25 });
  assert.equal(captured.url.pathname, '/rest/v1/rpc/recruitos_billing_cashfree_payment_evidence_read');
  assert.equal(captured.body.p_tenant_id, tenantId);
  assert.equal(captured.body.p_actor_id, actorId);
  assert.equal(captured.body.p_limit, 25);
  assert.equal(captured.init.method, 'POST');
  assert.deepEqual(result, { events: [{ amountPaise: 176900, currency: 'INR' }], truncated: true });
});

test('Cashfree payment evidence read rejects invalid actors and limits before network access', async () => {
  let called = false;
  const repo = repository(async () => { called = true; return Response.json({ events: [], truncated: false }); });
  await assert.rejects(() => repo.listCashfreePaymentEvidence({ actorId: 'not-a-uuid', limit: 10 }), /UUID/);
  await assert.rejects(() => repo.listCashfreePaymentEvidence({ actorId, limit: 101 }), /between 1 and 100/);
  assert.equal(called, false);
});

test('Cashfree payment evidence read fails closed on malformed projections and permission errors', async () => {
  const malformed = repository(async () => Response.json({ events: 'not-an-array', truncated: false }));
  await assert.rejects(() => malformed.listCashfreePaymentEvidence({ actorId }), /projection is invalid/);

  const forbidden = repository(async () => Response.json({ code: '42501', message: 'private SQL detail' }, { status: 400 }));
  await assert.rejects(
    () => forbidden.listCashfreePaymentEvidence({ actorId }),
    (error) => error.status === 403 && !error.message.includes('private SQL detail'),
  );
});
