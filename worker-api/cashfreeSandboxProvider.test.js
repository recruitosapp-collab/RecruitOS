import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto, createHmac } from 'node:crypto';
import { createCashfreeSandboxProvider } from './cashfreeSandboxProvider.js';

const sandbox = (overrides = {}) => createCashfreeSandboxProvider({
  mode: 'sandbox',
  clientId: 'sandbox-id',
  clientSecret: 'sandbox-secret',
  webhookSecret: 'separate-webhook-secret',
  cryptoImpl: webcrypto,
  fetchImpl: async (url, init) => ({
    ok: true,
    status: 200,
    json: async () => ({
      cf_order_id: 987654,
      order_id: JSON.parse(init.body).order_id,
      payment_session_id: 'sandbox-session',
    }),
  }),
  ...overrides,
});

test('provider is disabled unless sandbox mode and required API credentials are explicit', () => {
  assert.equal(createCashfreeSandboxProvider({ mode: 'production', clientId: 'live', clientSecret: 'live', webhookSecret: 'hook' }).ready, false);
  assert.equal(createCashfreeSandboxProvider({ mode: 'sandbox', clientId: 'id', clientSecret: 'secret', cryptoImpl: webcrypto }).ready, true);
  assert.equal(createCashfreeSandboxProvider({
    mode: 'sandbox', clientId: 'id', clientSecret: 'sandbox-secret', cryptoImpl: webcrypto,
  }).ready, true);
  assert.equal(createCashfreeSandboxProvider({
    mode: 'sandbox', clientId: 'id', clientSecret: 'sandbox-secret',
    webhookSecret: 'dedicated-hook-secret', cryptoImpl: webcrypto,
  }).ready, true);
  assert.equal(sandbox().ready, true);
});

test('webhook HMAC falls back to the required Cashfree client secret when no override exists', async () => {
  const provider = createCashfreeSandboxProvider({
    mode: 'sandbox',
    clientId: 'sandbox-id',
    clientSecret: 'cashfree-app-secret',
    cryptoImpl: webcrypto,
    fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({}) }),
  });
  const timestamp = '1700000000001';
  const rawBody = '{"type":"PAYMENT_SUCCESS"}';
  const signature = createHmac('sha256', 'cashfree-app-secret').update(timestamp).update(rawBody).digest('base64');
  assert.equal(await provider.verifyWebhook(new Headers({
    'x-webhook-signature': signature,
    'x-webhook-timestamp': timestamp,
  }), rawBody), true);
});

test('order creation uses only the fixed Cashfree sandbox origin and server-derived INR amount', async () => {
  let called;
  const provider = sandbox({
    fetchImpl: async (url, init) => {
      called = { url, init };
      return { ok: true, status: 200, json: async () => ({ cf_order_id: 123, payment_session_id: 'session-1' }) };
    },
  });
  const result = await provider.createOrder({
    orderId: 'rco_123e4567-e89b-42d3-a456-426614174000',
    amountPaise: 176900,
    customerId: 'tenant-1',
    customerPhone: '9876543210',
    returnUrl: 'https://app.example.test/billing/return',
    notifyUrl: 'https://app.example.test/api/billing/cashfree/webhook',
  });
  assert.equal(called.url, 'https://sandbox.cashfree.com/pg/orders');
  assert.equal(called.init.headers['x-client-id'], 'sandbox-id');
  assert.equal(called.init.headers['x-client-secret'], 'sandbox-secret');
  assert.equal(called.init.headers['x-idempotency-key'], 'rco_123e4567-e89b-42d3-a456-426614174000');
  assert.equal(JSON.parse(called.init.body).order_amount, 1769);
  assert.equal(JSON.parse(called.init.body).order_currency, 'INR');
  assert.equal(result.paymentSessionId, 'session-1');
  assert.equal(result.providerOrderId, '123');
});

test('provider rejects production/missing sandbox configuration before any network call', async () => {
  let calls = 0;
  const provider = createCashfreeSandboxProvider({
    mode: 'production',
    clientId: 'live-id',
    clientSecret: 'live-secret',
    webhookSecret: 'live-hook',
    cryptoImpl: webcrypto,
    fetchImpl: async () => { calls += 1; },
  });
  await assert.rejects(provider.createOrder({}), { code: 'CASHFREE_NOT_CONFIGURED' });
  assert.equal(calls, 0);
});

test('webhook verification signs the exact timestamp plus raw body and rejects tampering', async () => {
  const provider = sandbox();
  const timestamp = '1700000000000';
  const rawBody = '{"type":"PAYMENT_SUCCESS","data":{"payment":{"cf_payment_id":"p1"}}}';
  const signature = createHmac('sha256', 'separate-webhook-secret').update(timestamp).update(rawBody).digest('base64');
  const headers = new Headers({ 'x-webhook-signature': signature, 'x-webhook-timestamp': timestamp });
  assert.equal(await provider.verifyWebhook(headers, rawBody), true);
  assert.equal(await provider.verifyWebhook(headers, rawBody + ' '), false);
  assert.equal(await provider.verifyWebhook(new Headers(), rawBody), false);
});
