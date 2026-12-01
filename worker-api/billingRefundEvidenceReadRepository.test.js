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

test('refund evidence read uses a tenant-pinned Owner RPC and returns only its bounded projection', async () => {
  let captured;
  const expected = {
    events: [{
      invoiceNumber: 'INV-2026-001',
      providerStatus: 'PENDING',
      outcome: 'pending',
      amountPaise: 11800,
      currency: 'INR',
      eventTime: '2026-12-01T10:00:00Z',
      receivedAt: '2026-12-01T10:01:00Z',
    }],
    truncated: false,
  };
  const repo = repository(async (url, init) => {
    captured = { url, init, body: JSON.parse(init.body) };
    return Response.json(expected);
  });
  const result = await repo.listCashfreeRefundProviderEvidence({ actorId, limit: 25 });
  assert.deepEqual(result, expected);
  assert.equal(captured.url.pathname, '/rest/v1/rpc/recruitos_billing_refund_provider_evidence_read');
  assert.deepEqual(captured.body, { p_tenant_id: tenantId, p_actor_id: actorId, p_limit: 25 });
  assert.equal(captured.init.method, 'POST');
});

test('refund evidence read rejects invalid actor and limit before network access', async () => {
  let called = false;
  const repo = repository(async () => { called = true; return Response.json({ events: [], truncated: false }); });
  await assert.rejects(() => repo.listCashfreeRefundProviderEvidence({ actorId: 'not-a-uuid' }), /UUID/);
  await assert.rejects(() => repo.listCashfreeRefundProviderEvidence({ actorId, limit: 101 }), /between 1 and 100/);
  assert.equal(called, false);
});

test('refund evidence read rejects malformed RPC projection and maps permission failures without leaking database text', async () => {
  const malformed = repository(async () => Response.json({ events: 'not-an-array', truncated: false }));
  await assert.rejects(() => malformed.listCashfreeRefundProviderEvidence({ actorId }), /projection is invalid/);

  const forbidden = repository(async () => Response.json({ code: '42501', message: 'private SQL detail' }, { status: 400 }));
  await assert.rejects(
    () => forbidden.listCashfreeRefundProviderEvidence({ actorId }),
    (error) => error.status === 403 && !error.message.includes('private SQL detail'),
  );
});
