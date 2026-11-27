import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createCashfreeSandboxProvider } from './cashfreeSandboxProvider.js';

const env = {
  CASHFREE_ENV: 'sandbox',
  CASHFREE_CLIENT_ID: 'fake-cashfree-client-id',
  CASHFREE_CLIENT_SECRET: 'fake-cashfree-client-secret',
  CASHFREE_WEBHOOK_SECRET: 'fake-cashfree-webhook-secret',
  CASHFREE_API_VERSION: '2025-01-01',
  CASHFREE_RETURN_URL: 'https://recruitos.test/billing/return',
  CASHFREE_RETURN_ORIGIN: 'https://recruitos.test',
};
const now = Date.parse('2026-11-27T12:00:00.000Z');

test('provider is disabled unless explicitly configured for sandbox', () => {
  assert.equal(createCashfreeSandboxProvider({ env: { ...env, CASHFREE_ENV: 'production' }, now: () => now }).ready, false);
  assert.equal(createCashfreeSandboxProvider({ env: { ...env, CASHFREE_CLIENT_SECRET: '' }, now: () => now }).ready, false);
  assert.equal(createCashfreeSandboxProvider({ env: { ...env, CASHFREE_RETURN_ORIGIN: 'https://attacker.test' }, now: () => now }).ready, false);
});

test('creates only a fixed-origin sandbox order with idempotency and no credentials in URL/body', async () => {
  let captured;
  const provider = createCashfreeSandboxProvider({
    env, now: () => now,
    fetchImpl: async (url, init) => {
      captured = { url: String(url), init };
      return Response.json({ order_id: 'rct_order_123', payment_session_id: 'sandbox-session', order_status: 'ACTIVE' });
    },
  });
  const result = await provider.createOrder({
    orderId: 'rct_order_123', amountPaise: 94_282, idempotencyKey: '123e4567-e89b-42d3-a456-426614174000',
    customerId: 'tenant-ref', customerEmail: 'owner@example.test', customerPhone: '9876543210',
  });
  assert.equal(result.paymentSessionId, 'sandbox-session');
  assert.equal(captured.url, 'https://sandbox.cashfree.com/pg/orders');
  assert.equal(captured.init.headers['x-idempotency-key'], '123e4567-e89b-42d3-a456-426614174000');
  assert.equal(captured.init.headers['x-client-secret'], env.CASHFREE_CLIENT_SECRET);
  assert.equal(captured.init.body.includes(env.CASHFREE_CLIENT_SECRET), false);
  assert.equal(captured.url.includes(env.CASHFREE_CLIENT_SECRET), false);
});

test('rejects invalid order input before provider request', async () => {
  let calls = 0;
  const provider = createCashfreeSandboxProvider({ env, now: () => now, fetchImpl: async () => { calls++; return Response.json({}); } });
  await assert.rejects(provider.createOrder({
    orderId: 'bad', amountPaise: 0, idempotencyKey: 'bad', customerId: 'tenant',
    customerEmail: 'not-an-email', customerPhone: '123',
  }));
  assert.equal(calls, 0);
});

test('verifies Cashfree webhook HMAC and rejects stale timestamps', async () => {
  const provider = createCashfreeSandboxProvider({ env, now: () => now, fetchImpl: async () => Response.json({}) });
  const rawBody = JSON.stringify({ event: 'PAYMENT_SUCCESS' });
  const timestamp = String(now);
  const signature = createHmac('sha256', env.CASHFREE_WEBHOOK_SECRET).update(timestamp + rawBody).digest('base64');
  assert.equal(await provider.verifyWebhookSignature({ rawBody, timestamp, signature }), true);
  assert.equal(await provider.verifyWebhookSignature({ rawBody, timestamp: String(now - 600_000), signature }), false);
  assert.equal(await provider.verifyWebhookSignature({ rawBody, timestamp, signature: 'invalid' }), false);
});

test('verifies order/payment amount, currency and unique successful payment', async () => {
  let calls = 0;
  const provider = createCashfreeSandboxProvider({
    env, now: () => now,
    fetchImpl: async (url) => {
      calls++;
      if (String(url).endsWith('/payments')) return Response.json([{
        order_id: 'rct_order_123', payment_status: 'SUCCESS', payment_currency: 'INR',
        payment_amount: 942.82, cf_payment_id: 'payment-1', payment_time: '2026-11-27T12:00:00Z',
      }]);
      return Response.json({ order_id: 'rct_order_123', order_currency: 'INR', order_amount: 942.82, order_status: 'PAID' });
    },
  });
  const result = await provider.verifyOrderPayment({ orderId: 'rct_order_123', expectedAmountPaise: 94_282 });
  assert.equal(result.paid, true);
  assert.equal(result.paymentReference, 'payment-1');
  assert.equal(calls, 2);
});

test('rejects mismatched or duplicated successful Cashfree payments', async () => {
  const provider = createCashfreeSandboxProvider({
    env, now: () => now,
    fetchImpl: async (url) => String(url).endsWith('/payments')
      ? Response.json([
        { order_id: 'rct_order_123', payment_status: 'SUCCESS', payment_currency: 'INR', payment_amount: 942.82, cf_payment_id: 'p1' },
        { order_id: 'rct_order_123', payment_status: 'SUCCESS', payment_currency: 'INR', payment_amount: 942.82, cf_payment_id: 'p2' },
      ])
      : Response.json({ order_id: 'rct_order_123', order_currency: 'INR', order_amount: 942.82, order_status: 'PAID' }),
  });
  const result = await provider.verifyOrderPayment({ orderId: 'rct_order_123', expectedAmountPaise: 94_282 });
  assert.deepEqual(result, { ok: false, code: 'CASHFREE_MULTIPLE_SUCCESS_PAYMENTS' });
});

test('never returns a production API origin', () => {
  const provider = createCashfreeSandboxProvider({ env: { ...env, CASHFREE_ENV: 'production' }, now: () => now });
  assert.equal(provider.ready, false);
  assert.equal(provider.mode, 'disabled');
});
