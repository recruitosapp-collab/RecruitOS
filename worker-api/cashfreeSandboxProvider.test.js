import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { createCashfreeSandboxProvider, cashfreeSandboxOrigin } from './cashfreeSandboxProvider.js';

const baseEnv = {
  CASHFREE_ENV: 'sandbox',
  CASHFREE_CLIENT_ID: 'sandbox-client',
  CASHFREE_CLIENT_SECRET: 'sandbox-client-secret',
  CASHFREE_WEBHOOK_SECRET: 'dedicated-webhook-secret',
  CASHFREE_API_VERSION: '2025-01-01',
};
const orderId = 'rco_123e4567-e89b-42d3-a456-426614174000';

test('Cashfree provider is disabled unless sandbox mode and credentials are explicit', () => {
  const missing = createCashfreeSandboxProvider({ env: {}, fetchImpl: async () => { throw new Error('must not fetch'); }, cryptoImpl: webcrypto });
  const live = createCashfreeSandboxProvider({ env: { ...baseEnv, CASHFREE_ENV: 'production' }, fetchImpl: async () => { throw new Error('must not fetch'); }, cryptoImpl: webcrypto });
  assert.equal(missing.orderReady, false);
  assert.equal(missing.webhookReady, false);
  assert.equal(live.orderReady, false);
  assert.equal(live.webhookReady, false);
  assert.equal(live.mode, 'disabled');
});

test('Cashfree order uses fixed sandbox origin, server-supplied amount and idempotent order ID', async () => {
  let captured;
  const provider = createCashfreeSandboxProvider({
    env: baseEnv,
    cryptoImpl: webcrypto,
    fetchImpl: async (url, init) => {
      captured = { url: String(url), init, body: JSON.parse(init.body) };
      return new Response(JSON.stringify({ cf_order_id: 778899, payment_session_id: 'sandbox-session' }), { status: 200 });
    },
  });
  const result = await provider.createOrder({
    orderId, amountPaise: 176900, customerId: 'owner-user', customerName: 'Owner',
    customerEmail: 'owner@example.test', customerPhone: '+919876543210',
    returnUrl: 'https://app.example.test/billing/return',
    notifyUrl: 'https://api.example.test/api/billing/cashfree/webhook',
  });
  assert.equal(captured.url, cashfreeSandboxOrigin + '/orders');
  assert.equal(captured.init.method, 'POST');
  assert.equal(captured.init.headers['x-client-id'], 'sandbox-client');
  assert.equal(captured.init.headers['x-idempotency-key'], orderId);
  assert.equal(captured.body.order_amount, 1769);
  assert.equal(captured.body.order_currency, 'INR');
  assert.equal(result.providerOrderId, '778899');
  assert.equal(result.paymentSessionId, 'sandbox-session');
  assert.equal(JSON.stringify(result).includes('sandbox-client-secret'), false);
  assert.equal(captured.init.headers['x-client-secret'], 'sandbox-client-secret');
});

test('Cashfree order refuses invalid amount, phone and non-HTTPS return URL before fetch', async () => {
  let calls = 0;
  const provider = createCashfreeSandboxProvider({ env: baseEnv, cryptoImpl: webcrypto, fetchImpl: async () => { calls += 1; } });
  const valid = { orderId, amountPaise: 100, customerId: 'owner', customerPhone: '9876543210', returnUrl: 'https://app.example.test/return' };
  await assert.rejects(provider.createOrder({ ...valid, amountPaise: 0 }), { code: 'CASHFREE_ORDER_INPUT_INVALID' });
  await assert.rejects(provider.createOrder({ ...valid, customerPhone: '123' }), { code: 'CASHFREE_ORDER_INPUT_INVALID' });
  await assert.rejects(provider.createOrder({ ...valid, returnUrl: 'http://app.example.test/return' }), /HTTPS URL/);
  assert.equal(calls, 0);
});

test('Cashfree webhook HMAC uses exact timestamp plus raw body and dedicated secret', async () => {
  const provider = createCashfreeSandboxProvider({ env: baseEnv, fetchImpl: async () => { throw new Error('not used'); }, cryptoImpl: webcrypto });
  const timestamp = '1700000000';
  const rawBody = '{"type":"PAYMENT_SUCCESS","data":{"order":{"order_id":"rco_test"}}}';
  const key = await webcrypto.subtle.importKey('raw', new TextEncoder().encode(baseEnv.CASHFREE_WEBHOOK_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const digest = await webcrypto.subtle.sign('HMAC', key, new TextEncoder().encode(timestamp + rawBody));
  const signature = btoa(String.fromCharCode(...new Uint8Array(digest)));
  assert.equal(await provider.verifyWebhook({ signature, timestamp, rawBody }), true);
  assert.equal(await provider.verifyWebhook({ signature, timestamp, rawBody: rawBody + ' ' }), false);
  assert.equal(await provider.verifyWebhook({ signature, timestamp, rawBody, secret: 'ignored' }), true);
  assert.equal(await provider.verifyWebhook({ signature, timestamp: 'bad', rawBody }), false);
});

test('webhook verification fails closed without a dedicated webhook secret', async () => {
  const provider = createCashfreeSandboxProvider({
    env: { ...baseEnv, CASHFREE_WEBHOOK_SECRET: '' },
    fetchImpl: async () => { throw new Error('not used'); },
    cryptoImpl: webcrypto,
  });
  assert.equal(provider.webhookReady, false);
  assert.equal(await provider.verifyWebhook({ signature: 'x', timestamp: '1', rawBody: '{}' }), false);
});
