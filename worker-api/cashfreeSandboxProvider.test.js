import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { createCashfreeSandboxProvider, cashfreeSandboxOrigin } from './cashfreeSandboxProvider.js';

const baseEnv = {
  CASHFREE_ENV: 'sandbox',
  CASHFREE_CLIENT_ID: 'sandbox-client',
  CASHFREE_CLIENT_SECRET: 'sandbox-client-secret',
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
    returnUrl: 'https://app.example.test/billing/return?order_id={order_id}',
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
  const valid = { orderId, amountPaise: 100, customerId: 'owner', customerPhone: '9876543210', returnUrl: 'https://app.example.test/return?order_id={order_id}' };
  await assert.rejects(provider.createOrder({ ...valid, amountPaise: 0 }), { code: 'CASHFREE_ORDER_INPUT_INVALID' });
  await assert.rejects(provider.createOrder({ ...valid, customerPhone: '123' }), { code: 'CASHFREE_ORDER_INPUT_INVALID' });
  await assert.rejects(provider.createOrder({ ...valid, returnUrl: 'http://app.example.test/return' }), /HTTPS URL/);
  assert.equal(calls, 0);
});

test('Cashfree AI credit top-up uses a fixed order note and rejects unknown order purpose', async () => {
  let calls = 0;
  let note = '';
  const provider = createCashfreeSandboxProvider({
    env: baseEnv,
    cryptoImpl: webcrypto,
    fetchImpl: async (_url, init) => {
      calls += 1;
      note = JSON.parse(init.body).order_note;
      return new Response(JSON.stringify({ cf_order_id: 778899, payment_session_id: 'sandbox-session' }), { status: 200 });
    },
  });
  const input = {
    orderId, amountPaise: 12345, customerId: 'owner', customerPhone: '9876543210',
    returnUrl: 'https://app.example.test/return?order_id={order_id}',
  };
  await assert.rejects(provider.createOrder({ ...input, orderPurpose: 'arbitrary-note' }), { code: 'CASHFREE_ORDER_INPUT_INVALID' });
  assert.equal(calls, 0);
  await provider.createOrder({ ...input, orderPurpose: 'ai_credit_topup' });
  assert.equal(calls, 1);
  assert.equal(note, 'RecruitOS AI credit top-up');
});

test('Cashfree webhook HMAC uses exact timestamp plus raw body and dedicated secret', async () => {
  const provider = createCashfreeSandboxProvider({ env: baseEnv, fetchImpl: async () => { throw new Error('not used'); }, cryptoImpl: webcrypto });
  const timestamp = '1700000000';
  const rawBody = '{"type":"PAYMENT_SUCCESS","data":{"order":{"order_id":"rco_test"}}}';
  const key = await webcrypto.subtle.importKey('raw', new TextEncoder().encode(baseEnv.CASHFREE_CLIENT_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const digest = await webcrypto.subtle.sign('HMAC', key, new TextEncoder().encode(timestamp + rawBody));
  const signature = btoa(String.fromCharCode(...new Uint8Array(digest)));
  assert.equal(await provider.verifyWebhook({ signature, timestamp, rawBody }), true);
  assert.equal(await provider.verifyWebhook({ signature, timestamp, rawBody: rawBody + ' ' }), false);
  assert.equal(await provider.verifyWebhook({ signature, timestamp, rawBody, secret: 'ignored' }), true);
  assert.equal(await provider.verifyWebhook({ signature, timestamp: 'bad', rawBody }), false);
});

test('webhook verification fails closed without Cashfree client credentials', async () => {
  const provider = createCashfreeSandboxProvider({
    env: { ...baseEnv, CASHFREE_CLIENT_SECRET: '' },
    fetchImpl: async () => { throw new Error('not used'); },
    cryptoImpl: webcrypto,
  });
  assert.equal(provider.webhookReady, false);
  assert.equal(provider.orderReady, false);
  await assert.rejects(provider.createOrder({ orderId, amountPaise: 100, customerId: 'owner', customerPhone: '9876543210', returnUrl: 'https://app.example.test/return?order_id={order_id}' }), { code: 'CASHFREE_SANDBOX_NOT_CONFIGURED' });
  assert.equal(await provider.verifyWebhook({ signature: 'x', timestamp: '1', rawBody: '{}' }), false);
});

const providerOrder = {
  order_id: orderId, cf_order_id: 778899, order_currency: 'INR',
  order_amount: '1769.00', order_status: 'PAID',
};
const successfulPayment = {
  order_id: orderId, cf_payment_id: '98765', payment_status: 'SUCCESS',
  payment_currency: 'INR', payment_amount: '1769.00', payment_time: '2026-11-27T00:00:00Z',
};
function verificationProvider({ order = providerOrder, payments = [successfulPayment] } = {}) {
  const calls = [];
  const provider = createCashfreeSandboxProvider({
    env: baseEnv, cryptoImpl: webcrypto,
    fetchImpl: async (url, init) => {
      calls.push({ url: String(url), method: init.method });
      return new Response(JSON.stringify(String(url).endsWith('/payments') ? payments : order), { status: 200 });
    },
  });
  return { provider, calls };
}

test('provider verifies exact PAID order and exactly one matching successful payment', async () => {
  const { provider, calls } = verificationProvider();
  const result = await provider.verifyPayment({
    orderId, expectedAmountPaise: 176900, expectedProviderOrderId: '778899',
    expectedPaymentId: '98765', eventType: 'PAYMENT_SUCCESS',
  });
  assert.equal(result.ok, true);
  assert.equal(result.paid, true);
  assert.equal(result.paymentId, '98765');
  assert.deepEqual(calls.map((call) => call.url), [
    cashfreeSandboxOrigin + '/orders/' + orderId,
    cashfreeSandboxOrigin + '/orders/' + orderId + '/payments',
  ]);
});

test('provider rejects order, amount, currency and provider-order mismatches', async () => {
  const wrongOrder = verificationProvider({ order: { ...providerOrder, order_id: 'other' } });
  assert.equal((await wrongOrder.provider.verifyPayment({ orderId, expectedAmountPaise: 176900, expectedProviderOrderId: '778899', expectedPaymentId: '98765', eventType: 'PAYMENT_SUCCESS' })).code, 'ORDER_ID_MISMATCH');
  const wrongAmount = verificationProvider({ order: { ...providerOrder, order_amount: '1769.01' } });
  assert.equal((await wrongAmount.provider.verifyPayment({ orderId, expectedAmountPaise: 176900, expectedProviderOrderId: '778899', expectedPaymentId: '98765', eventType: 'PAYMENT_SUCCESS' })).code, 'ORDER_AMOUNT_MISMATCH');
  const wrongCurrency = verificationProvider({ order: { ...providerOrder, order_currency: 'USD' } });
  assert.equal((await wrongCurrency.provider.verifyPayment({ orderId, expectedAmountPaise: 176900, expectedProviderOrderId: '778899', expectedPaymentId: '98765', eventType: 'PAYMENT_SUCCESS' })).code, 'ORDER_CURRENCY_MISMATCH');
  const wrongProvider = verificationProvider({ order: { ...providerOrder, cf_order_id: 1 } });
  assert.equal((await wrongProvider.provider.verifyPayment({ orderId, expectedAmountPaise: 176900, expectedProviderOrderId: '778899', expectedPaymentId: '98765', eventType: 'PAYMENT_SUCCESS' })).code, 'PROVIDER_ORDER_ID_MISMATCH');
});

test('provider rejects multiple successes, payment identity mismatch and amount mismatch', async () => {
  const multiple = verificationProvider({ payments: [successfulPayment, { ...successfulPayment, cf_payment_id: '98766' }] });
  assert.equal((await multiple.provider.verifyPayment({ orderId, expectedAmountPaise: 176900, expectedProviderOrderId: '778899', expectedPaymentId: '98765', eventType: 'PAYMENT_SUCCESS' })).code, 'MULTIPLE_SUCCESS_PAYMENTS');
  const wrongPayment = verificationProvider({ payments: [{ ...successfulPayment, cf_payment_id: 'other' }] });
  assert.equal((await wrongPayment.provider.verifyPayment({ orderId, expectedAmountPaise: 176900, expectedProviderOrderId: '778899', expectedPaymentId: '98765', eventType: 'PAYMENT_SUCCESS' })).code, 'PAYMENT_REFERENCE_NOT_FOUND');
  const wrongAmount = verificationProvider({ payments: [{ ...successfulPayment, payment_amount: '1769.01' }] });
  assert.equal((await wrongAmount.provider.verifyPayment({ orderId, expectedAmountPaise: 176900, expectedProviderOrderId: '778899', expectedPaymentId: '98765', eventType: 'PAYMENT_SUCCESS' })).code, 'PAYMENT_AMOUNT_MISMATCH');
});

test('provider leaves a success pending until order is PAID and verifies terminal failures', async () => {
  const pending = verificationProvider({ order: { ...providerOrder, order_status: 'ACTIVE' } });
  const pendingResult = await pending.provider.verifyPayment({ orderId, expectedAmountPaise: 176900, expectedProviderOrderId: '778899', expectedPaymentId: '98765', eventType: 'PAYMENT_SUCCESS' });
  assert.equal(pendingResult.ok, true);
  assert.equal(pendingResult.pending, true);
  const failedPayment = { ...successfulPayment, payment_status: 'FAILED' };
  const failed = verificationProvider({ order: { ...providerOrder, order_status: 'ACTIVE' }, payments: [failedPayment] });
  const failedResult = await failed.provider.verifyPayment({ orderId, expectedAmountPaise: 176900, expectedProviderOrderId: '778899', expectedPaymentId: '98765', eventType: 'PAYMENT_FAILED' });
  assert.equal(failedResult.ok, true);
  assert.equal(failedResult.terminalFailure, true);
});

test('provider refuses a failure webhook when provider records a successful payment', async () => {
  const { provider } = verificationProvider();
  const result = await provider.verifyPayment({
    orderId, expectedAmountPaise: 176900, expectedProviderOrderId: '778899',
    expectedPaymentId: '98765', eventType: 'PAYMENT_FAILED',
  });
  assert.equal(result.ok, false);
  assert.equal(result.code, 'PAYMENT_EVENT_STATUS_MISMATCH');
});

test('provider accepts a matching order when optional cf_order_id is omitted by the API response', async () => {
  const { provider } = verificationProvider({ order: { order_id: orderId, order_currency: 'INR', order_amount: '1769.00', order_status: 'PAID' } });
  const result = await provider.verifyPayment({
    orderId, expectedAmountPaise: 176900, expectedProviderOrderId: '778899',
    expectedPaymentId: '98765', eventType: 'PAYMENT_SUCCESS',
  });
  assert.equal(result.ok, true);
  assert.equal(result.paid, true);
});


test('Cashfree return URL preserves the literal order_id placeholder and rejects a missing placeholder before fetch', async () => {
  let calls = 0;
  let submitted;
  const provider = createCashfreeSandboxProvider({
    env: baseEnv,
    cryptoImpl: webcrypto,
    fetchImpl: async (url, init) => {
      calls += 1;
      submitted = JSON.parse(init.body).order_meta.return_url;
      return new Response(JSON.stringify({ cf_order_id: 778899, payment_session_id: 'sandbox-session' }), { status: 200 });
    },
  });
  const input = {
    orderId, amountPaise: 100, customerId: 'owner',
    customerPhone: '9876543210',
    returnUrl: 'https://app.example.test/billing/return?order_id={order_id}',
  };
  await assert.rejects(provider.createOrder({ ...input, returnUrl: 'https://app.example.test/billing/return' }), /\{order_id\} placeholder/);
  assert.equal(calls, 0);
  await provider.createOrder(input);
  assert.equal(calls, 1);
  assert.equal(submitted, input.returnUrl);
});


test('Cashfree webhook HMAC uses exact raw UTF-8 bytes without decode/re-encode loss', async () => {
  const provider = createCashfreeSandboxProvider({
    env: baseEnv, fetchImpl: async () => { throw new Error('not used'); }, cryptoImpl: webcrypto,
  });
  const timestamp = '1700000000';
  const rawBytes = new TextEncoder().encode('{"type":"PAYMENT_SUCCESS","note":"₹"}');
  const timestampBytes = new TextEncoder().encode(timestamp);
  const signedBytes = new Uint8Array(timestampBytes.length + rawBytes.length);
  signedBytes.set(timestampBytes);
  signedBytes.set(rawBytes, timestampBytes.length);
  const key = await webcrypto.subtle.importKey('raw', new TextEncoder().encode(baseEnv.CASHFREE_CLIENT_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const digest = await webcrypto.subtle.sign('HMAC', key, signedBytes);
  const signature = btoa(String.fromCharCode(...new Uint8Array(digest)));
  assert.equal(await provider.verifyWebhook({ signature, timestamp, rawBody: rawBytes }), true);
  const altered = rawBytes.slice();
  altered[altered.length - 2] ^= 1;
  assert.equal(await provider.verifyWebhook({ signature, timestamp, rawBody: altered }), false);
});
