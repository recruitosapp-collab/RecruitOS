import test from 'node:test';
import assert from 'node:assert/strict';
import { createCashfreeBillingRepository } from './cashfreeBillingRepository.js';

const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
const input = {
  orderId: 'rco_123e4567-e89b-42d3-a456-426614174001',
  cfPaymentId: '918812',
  merchantRefundId: 'refund_00912',
  providerRefundId: '1553338',
  amountPaise: 10081,
  currency: 'INR',
  status: 'SUCCESS',
  eventKind: 'refund_status',
  eventTime: '2026-12-01T04:45:30.000Z',
  payloadSha256: 'a'.repeat(64),
};

function repository(fetchImpl) {
  return createCashfreeBillingRepository({
    supabaseUrl: 'https://recruitos-test.supabase.co',
    serviceRoleKey: 'test-only-service-role-key',
    tenantId,
    fetchImpl,
  });
}

test('Cashfree refund reconciliation RPC resolves tenant from provider references, not caller input', async () => {
  let call;
  const repo = repository(async (url, init) => {
    call = { url: new URL(url), body: JSON.parse(init.body), init };
    return Response.json({ found: true, duplicate: false, outcome: 'applied_success' });
  });
  const result = await repo.reconcileCashfreeRefundWebhook(input);
  assert.deepEqual(result, { found: true, duplicate: false, outcome: 'applied_success' });
  assert.equal(call.url.pathname, '/rest/v1/rpc/recruitos_reconcile_cashfree_refund_webhook');
  assert.deepEqual(call.body, {
    p_order_id: input.orderId,
    p_cf_payment_id: input.cfPaymentId,
    p_merchant_refund_id: input.merchantRefundId,
    p_provider_refund_id: input.providerRefundId,
    p_refund_status: 'SUCCESS',
    p_amount_paise: 10081,
    p_currency: 'INR',
    p_event_kind: 'refund_status',
    p_event_time: input.eventTime,
    p_payload_sha256: input.payloadSha256,
  });
  assert.equal(Object.hasOwn(call.body, 'p_tenant_id'), false);
  assert.equal(Object.hasOwn(call.body, 'p_actor_id'), false);
  assert.equal(call.init.method, 'POST');
});

test('unmatched Cashfree refund returns a non-disclosing ignored result', async () => {
  const repo = repository(async () => Response.json({ found: false, ignored: true }));
  assert.deepEqual(await repo.reconcileCashfreeRefundWebhook(input), { found: false, ignored: true });
});

test('malformed provider references and hashes are rejected before network access', async () => {
  let called = false;
  const repo = repository(async () => { called = true; return Response.json({ found: true, duplicate: false, outcome: 'pending' }); });
  await assert.rejects(() => repo.reconcileCashfreeRefundWebhook({ ...input, cfPaymentId: 'not-numeric' }));
  await assert.rejects(() => repo.reconcileCashfreeRefundWebhook({ ...input, merchantRefundId: 'x' }));
  await assert.rejects(() => repo.reconcileCashfreeRefundWebhook({ ...input, amountPaise: 0 }));
  await assert.rejects(() => repo.reconcileCashfreeRefundWebhook({ ...input, currency: 'USD' }));
  await assert.rejects(() => repo.reconcileCashfreeRefundWebhook({ ...input, status: 'FAILED' }));
  await assert.rejects(() => repo.reconcileCashfreeRefundWebhook({ ...input, payloadSha256: 'not-a-hash' }));
  assert.equal(called, false);
});

test('malformed reconciliation RPC projections fail closed', async () => {
  const repo = repository(async () => Response.json({ found: true, duplicate: false, outcome: 'unknown' }));
  await assert.rejects(() => repo.reconcileCashfreeRefundWebhook(input), /response is invalid/);
});
