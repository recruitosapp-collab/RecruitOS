import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { createCashfreeSandboxProvider } from './cashfreeSandboxProvider.js';

const orderId = 'rco_123e4567-e89b-42d3-a456-426614174001';
const paymentReference = '123456789';
const refundId = 'rfr_55555555555545558555555555555555';
const idempotencyKey = '55555555-5555-4555-8555-555555555555';

function provider(fetchImpl, mode = 'sandbox') {
  return createCashfreeSandboxProvider({
    mode,
    clientId: 'sandbox-client',
    clientSecret: 'sandbox-secret',
    webhookSecret: 'sandbox-webhook-secret',
    apiVersion: '2025-01-01',
    fetchImpl,
    cryptoImpl: webcrypto,
  });
}

const response = (payload, status = 200) => new Response(JSON.stringify(payload), {
  status,
  headers: { 'Content-Type': 'application/json' },
});

test('Cashfree refund uses fixed sandbox origin, exact INR amount and stable UUID idempotency', async () => {
  let captured;
  const client = provider(async (url, init) => {
    captured = { url, init, body: JSON.parse(init.body) };
    return response({
      cf_payment_id: paymentReference,
      cf_refund_id: '987654321',
      order_id: orderId,
      refund_id: refundId,
      entity: 'refund',
      refund_amount: 50,
      refund_currency: 'INR',
      refund_type: 'MERCHANT_INITIATED',
      refund_status: 'PENDING',
    });
  });
  const result = await client.createRefund({
    orderId, paymentReference, amountPaise: 5000, refundId, idempotencyKey,
  });
  assert.equal(result.refundStatus, 'PENDING');
  assert.equal(result.providerRefundId, '987654321');
  assert.equal(captured.url, 'https://sandbox.cashfree.com/pg/orders/' + orderId + '/refunds');
  assert.equal(captured.init.method, 'POST');
  assert.equal(captured.init.headers['x-idempotency-key'], idempotencyKey);
  assert.equal(captured.body.refund_amount, 50);
  assert.equal(captured.body.refund_id, refundId);
  assert.equal(captured.body.refund_note, 'RecruitOS approved refund');
  assert.equal(captured.body.refund_speed, 'STANDARD');
});

test('Cashfree refund rejects mismatched order, payment, amount and merchant refund ID', async () => {
  const client = provider(async () => response({
    cf_payment_id: '999999999',
    cf_refund_id: '987654321',
    order_id: orderId,
    refund_id: 'different-refund',
    entity: 'refund',
    refund_amount: 49,
    refund_currency: 'INR',
    refund_type: 'MERCHANT_INITIATED',
    refund_status: 'SUCCESS',
  }));
  await assert.rejects(() => client.createRefund({
    orderId, paymentReference, amountPaise: 5000, refundId, idempotencyKey,
  }), (error) => error.code === 'CASHFREE_REFUND_RESPONSE_MISMATCH' && error.status === 502);
});

test('Cashfree refund requires explicit sandbox mode and valid UUID idempotency', async () => {
  let called = false;
  const disabled = provider(async () => { called = true; return response({}); }, 'production');
  await assert.rejects(() => disabled.createRefund({
    orderId, paymentReference, amountPaise: 5000, refundId, idempotencyKey,
  }), (error) => error.code === 'CASHFREE_NOT_CONFIGURED');
  assert.equal(called, false);

  const enabled = provider(async () => { called = true; return response({}); });
  await assert.rejects(() => enabled.createRefund({
    orderId, paymentReference, amountPaise: 5000, refundId, idempotencyKey: 'not-a-uuid',
  }), (error) => error.code === 'INVALID_CASHFREE_REFUND');
  assert.equal(called, false);
});


test('Cashfree Get Refund uses the fixed sandbox path and validates the exact refund snapshot', async () => {
  let captured;
  const client = provider(async (url, init) => {
    captured = { url, init };
    return response({
      cf_payment_id: paymentReference,
      cf_refund_id: '987654321',
      order_id: orderId,
      refund_id: refundId,
      entity: 'refund',
      refund_amount: 50,
      refund_currency: 'INR',
      refund_type: 'MERCHANT_INITIATED',
      refund_status: 'SUCCESS',
    });
  });
  const result = await client.getRefund({
    orderId, paymentReference, amountPaise: 5000, refundId,
  });
  assert.equal(captured.url, 'https://sandbox.cashfree.com/pg/orders/' + orderId + '/refunds/' + refundId);
  assert.equal(captured.init.method, undefined);
  assert.equal(result.refundStatus, 'SUCCESS');
  assert.equal(result.providerRefundId, '987654321');
});

test('Cashfree Get Refund treats only provider 404 as not found and fails closed on mismatches', async () => {
  const missing = provider(async () => ({ ok: false, status: 404, json: async () => ({ message: 'not found' }) }));
  assert.equal(await missing.getRefund({ orderId, paymentReference, amountPaise: 5000, refundId }), null);

  const mismatch = provider(async () => response({
    cf_payment_id: '999999999',
    cf_refund_id: '987654321',
    order_id: orderId,
    refund_id: refundId,
    entity: 'refund',
    refund_amount: 50,
    refund_currency: 'INR',
    refund_type: 'MERCHANT_INITIATED',
    refund_status: 'SUCCESS',
  }));
  await assert.rejects(() => mismatch.getRefund({
    orderId, paymentReference, amountPaise: 5000, refundId,
  }), (error) => error.code === 'CASHFREE_REFUND_LOOKUP_MISMATCH' && error.status === 502);
});
