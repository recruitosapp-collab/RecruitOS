import test from 'node:test';
import assert from 'node:assert/strict';
import { createBillingRegistryRepository } from './billingRegistryRepository.js';

const tenantId = '11111111-1111-4111-8111-111111111111';
const actorId = '22222222-2222-4222-8222-222222222222';
const invoiceId = '33333333-3333-4333-8333-333333333333';

function repository(fetchImpl) {
  return createBillingRegistryRepository({
    supabaseUrl: 'https://recruitos-test.supabase.co',
    serviceRoleKey: 'test-only-service-role-key',
    tenantId,
    fetchImpl,
  });
}

test('Cashfree refund context RPC is tenant, actor and invoice pinned', async () => {
  let captured;
  const repo = repository(async (url, init) => {
    captured = { url, init, body: JSON.parse(init.body) };
    return Response.json({
      found: true,
      eligible: true,
      invoiceId,
      invoiceNumber: 'INV-2026-001',
      paymentReference: '123456789',
      providerOrderReference: 'rco_123e4567-e89b-42d3-a456-426614174001',
      paidAmountPaise: 11800,
      gstAmountPaise: 1800,
      paidAt: '2026-12-01T10:05:00.000Z',
      refundAccountDuplicate: false,
    });
  });
  const result = await repo.prepareCashfreeRefundContext({ actorId, invoiceId, requestedAmountPaise: 5000 });
  assert.equal(captured.url.pathname, '/rest/v1/rpc/recruitos_prepare_cashfree_refund');
  assert.equal(captured.body.p_tenant_id, tenantId);
  assert.equal(captured.body.p_actor_id, actorId);
  assert.equal(captured.body.p_invoice_id, invoiceId);
  assert.equal(captured.body.p_requested_amount_paise, 5000);
  assert.equal(result.providerOrderReference, 'rco_123e4567-e89b-42d3-a456-426614174001');
  assert.equal(result.paymentReference, '123456789');
  assert.equal(result.paidAmountPaise, 11800);
  assert.equal(result.gstAmountPaise, 1800);
});

test('Cashfree refund context refuses malformed provider identities and amount snapshots', async () => {
  const repo = repository(async () => Response.json({
    found: true,
    eligible: true,
    invoiceId,
    invoiceNumber: 'INV-2026-001',
    paymentReference: 'not-a-cashfree-payment',
    providerOrderReference: 'rco_123e4567-e89b-42d3-a456-426614174001',
    paidAmountPaise: 11800,
    gstAmountPaise: 1800,
    paidAt: '2026-12-01T10:05:00.000Z',
  }));
  await assert.rejects(() => repo.prepareCashfreeRefundContext({ actorId, invoiceId }), /failed validation/);
});

test('unreconciled and out-of-window payment contexts do not become eligible', async () => {
  const missing = repository(async () => Response.json({ found: false, reason: 'payment_not_exactly_reconciled' }));
  assert.deepEqual(await missing.prepareCashfreeRefundContext({ actorId, invoiceId }), {
    found: false, reason: 'payment_not_exactly_reconciled',
  });

  const expired = repository(async () => Response.json({
    found: true, eligible: false, reason: 'outside_provider_refund_window',
    invoiceId, invoiceNumber: 'INV-2026-001', paidAt: '2026-01-01T00:00:00.000Z',
  }));
  const result = await expired.prepareCashfreeRefundContext({ actorId, invoiceId });
  assert.equal(result.found, true);
  assert.equal(result.eligible, false);
});
