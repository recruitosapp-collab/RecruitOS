import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { cashfreeSandboxReadiness, createCashfreeSandboxProvider } from './cashfreeProvider.js';

const env = {
  CASHFREE_ENV: 'sandbox',
  CASHFREE_CLIENT_ID: 'test-client-id',
  CASHFREE_CLIENT_SECRET: 'test-client-secret',
  CASHFREE_WEBHOOK_SECRET: 'test-webhook-secret',
  CASHFREE_RETURN_URL: 'https://recruitos.test/billing/return',
  CASHFREE_API_VERSION: '2025-01-01',
};

async function signature(timestamp, rawBody) {
  const key = await webcrypto.subtle.importKey('raw', new TextEncoder().encode(env.CASHFREE_WEBHOOK_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const bytes = await webcrypto.subtle.sign('HMAC', key, new TextEncoder().encode(timestamp + rawBody));
  let binary = '';
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary);
}

test('Cashfree readiness is sandbox-only and reports binding names without values', () => {
  assert.equal(cashfreeSandboxReadiness(env).ready, true);
  const production = cashfreeSandboxReadiness({ ...env, CASHFREE_ENV: 'production' });
  assert.equal(production.ready, false);
  assert.deepEqual(production.invalid, ['CASHFREE_ENV']);
  const missing = cashfreeSandboxReadiness({ ...env, CASHFREE_CLIENT_SECRET: '', CASHFREE_WEBHOOK_SECRET: '' });
  assert.deepEqual(missing.missing, ['CASHFREE_CLIENT_SECRET', 'CASHFREE_WEBHOOK_SECRET']);
  assert.equal(JSON.stringify(missing).includes('test-client'), false);
});

test('Cashfree order creation uses only the fixed sandbox endpoint and keeps credentials in headers', async () => {
  let captured;
  const provider = createCashfreeSandboxProvider({
    env,
    cryptoImpl: webcrypto,
    timeoutSignal: () => undefined,
    fetchImpl: async (url, init) => {
      captured = { url: String(url), init };
      return Response.json({ order_id: 'rc_0123456789abcdef0123456789abcdef', payment_session_id: 'sandbox-session' });
    },
  });
  const result = await provider.createOrder({
    orderId: 'rc_0123456789abcdef0123456789abcdef',
    amountInr: 1769,
    customerId: 'owner-1',
    customerPhone: '+919876543210',
    customerEmail: 'owner@example.test',
    idempotencyKey: '123e4567-e89b-42d3-a456-426614174000',
  });
  assert.equal(provider.ready, true);
  assert.equal(captured.url, 'https://sandbox.cashfree.com/pg/orders');
  assert.equal(captured.init.headers['x-client-id'], env.CASHFREE_CLIENT_ID);
  assert.equal(captured.init.headers['x-client-secret'], env.CASHFREE_CLIENT_SECRET);
  assert.equal(captured.init.headers['x-idempotency-key'], '123e4567-e89b-42d3-a456-426614174000');
  assert.equal(captured.init.body.includes(env.CASHFREE_CLIENT_SECRET), false);
  assert.deepEqual(result, { orderId: 'rc_0123456789abcdef0123456789abcdef', paymentSessionId: 'sandbox-session' });
});

test('Cashfree provider rejects non-sandbox mode before network access', async () => {
  let calls = 0;
  const provider = createCashfreeSandboxProvider({
    env: { ...env, CASHFREE_ENV: 'production' },
    cryptoImpl: webcrypto,
    timeoutSignal: () => undefined,
    fetchImpl: async () => { calls++; return Response.json({}); },
  });
  assert.equal(provider.ready, false);
  await assert.rejects(provider.createOrder({
    orderId: 'rc_0123456789abcdef0123456789abcdef', amountInr: 100,
    customerId: 'owner', customerPhone: '9876543210', idempotencyKey: 'key',
  }), /not configured/);
  assert.equal(calls, 0);
});

test('Cashfree webhook signature verification uses timestamp plus exact raw body', async () => {
  const provider = createCashfreeSandboxProvider({ env, cryptoImpl: webcrypto, timeoutSignal: () => undefined, fetchImpl: async () => Response.json({}) });
  const rawBody = '{"type":"PAYMENT_SUCCESS_WEBHOOK"}';
  const timestamp = '1795800000';
  const valid = await signature(timestamp, rawBody);
  assert.equal(await provider.verifyWebhook({ signature: valid, timestamp, rawBody }), true);
  assert.equal(await provider.verifyWebhook({ signature: valid, timestamp, rawBody: rawBody + ' ' }), false);
  assert.equal(await provider.verifyWebhook({ signature: 'invalid', timestamp, rawBody }), false);
});

test('Cashfree webhook hashing returns a SHA-256 digest and rejects oversized payloads', async () => {
  const provider = createCashfreeSandboxProvider({ env, cryptoImpl: webcrypto, timeoutSignal: () => undefined, fetchImpl: async () => Response.json({}) });
  const digest = await provider.hashWebhook('payload');
  assert.match(digest, /^[0-9a-f]{64}$/);
  await assert.rejects(provider.hashWebhook('x'.repeat(65_537)));
});

test('Cashfree order input is bounded before making a network request', async () => {
  let calls = 0;
  const provider = createCashfreeSandboxProvider({
    env, cryptoImpl: webcrypto, timeoutSignal: () => undefined,
    fetchImpl: async () => { calls++; return Response.json({}); },
  });
  await assert.rejects(provider.createOrder({
    orderId: 'bad order', amountInr: 100, customerId: 'owner',
    customerPhone: '123', idempotencyKey: 'key',
  }));
  assert.equal(calls, 0);
});


test('webhook verification can be enabled with only sandbox webhook secret; checkout stays disabled', async () => {
  const webhookOnly = createCashfreeSandboxProvider({
    env: { CASHFREE_ENV: 'sandbox', CASHFREE_WEBHOOK_SECRET: env.CASHFREE_WEBHOOK_SECRET },
    cryptoImpl: webcrypto,
    fetchImpl: async () => { throw new Error('checkout must remain disabled'); },
  });
  const rawBody = '{"type":"PAYMENT_SUCCESS_WEBHOOK"}';
  const timestamp = '1795800000';
  assert.equal(webhookOnly.ready, false);
  assert.equal(webhookOnly.webhookReady, true);
  assert.equal(await webhookOnly.verifyWebhook({ signature: await signature(timestamp, rawBody), timestamp, rawBody }), true);
  await assert.rejects(webhookOnly.createOrder({
    orderId: 'rc_0123456789abcdef0123456789abcdef', amountInr: 100,
    customerId: 'owner', customerPhone: '9876543210', idempotencyKey: 'key',
  }));
});
