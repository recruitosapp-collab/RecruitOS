import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { handleCashfreeRoute } from './cashfreeRoutes.js';

const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
const user = { id: 'user-1', name: 'Owner', email: 'owner@example.test', isOwner: true, active: true };
const token = 'native-session-token';
const secret = 'cashfree-test-secret';

function request(body, path = '/api/billing/subscription') {
  return new Request('https://recruitos.test' + path, {
    method: 'POST',
    headers: { Cookie: 'recruitos_session=' + token, Origin: 'https://recruitos.test', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function pending() {
  return {
    planId: 'growth', planName: 'Growth', billingInterval: 'monthly',
    subtotalInr: 1499, gstPercent: 18, gstInr: 270, totalInr: 1769,
    orderId: 'rc_order_1', paymentSessionId: 'payment-session', status: 'pending',
  };
}

function harness({ actor = user, settings = { billing: { subscription: { status: 'free', planId: 'free', trialUsed: false }, pendingPayments: [pending()] } } } = {}) {
  const writes = [];
  const calls = [];
  const stores = {
    async readStore(key) { return key === 'users' ? [actor] : key === 'settings' ? settings : []; },
    async writeStore(key, value) { writes.push({ key, value }); },
    async addCashfreePendingPayment(value) { calls.push(['addPending', value]); return { created: true, duplicate: false }; },
    async finalizeCashfreePayment(value) { calls.push(['finalize', value]); return { alreadyPaid: false, subscription: value.subscription, invoice: value.invoice }; },
  };
  const sessions = { async get() { return { userId: actor.id, expiresAt: Date.now() + 60_000 }; }, async revoke() {} };
  const env = {
    RECRUITOS_TENANT_ID: tenantId,
    RECRUITOS_APP_URL: 'https://recruitos.test',
    CASHFREE_CLIENT_ID: 'client-id',
    CASHFREE_CLIENT_SECRET: secret,
    CASHFREE_WEBHOOK_SECRET: secret,
    CASHFREE_ENV: 'sandbox',
  };
  return { stores, sessions, env, writes, calls };
}

function cashfreeFetch(calls) {
  return async (url, init = {}) => {
    calls.push({ url: String(url), init });
    if (init.method === 'POST') return Response.json({ payment_session_id: 'session-created', order_expiry_time: '2026-11-26T00:00:00.000Z' });
    if (String(url).endsWith('/orders/rc_order_1')) return Response.json({ order_id: 'rc_order_1', order_amount: 1769, order_currency: 'INR', order_status: 'PAID' });
    if (String(url).endsWith('/orders/rc_order_1/payments')) return Response.json([{ order_id: 'rc_order_1', payment_status: 'SUCCESS', payment_amount: 1769, payment_currency: 'INR', cf_payment_id: 'cf-payment-1', payment_time: '2026-11-25T00:00:00.000Z' }]);
    throw new Error('Unexpected Cashfree request ' + url);
  };
}

test('starts a Cashfree checkout and persists the pending order atomically', async () => {
  const h = harness();
  const calls = [];
  const response = await handleCashfreeRoute(request({ action: 'start_checkout', planId: 'growth', billingInterval: 'monthly', customerPhone: '9876543210' }), {
    ...h, fetchImpl: cashfreeFetch(calls),
  });
  assert.equal(response.status, 201);
  const body = await response.json();
  assert.equal(body.paymentSessionId, 'session-created');
  assert.equal(body.mode, 'sandbox');
  assert.equal(calls[0].init.headers['x-client-secret'], secret);
  assert.equal(h.calls[0][0], 'addPending');
  assert.equal(h.calls[0][1].status, 'pending');
  assert.match(h.calls[0][1].orderId, /^rc_[a-f0-9]{32}$/);
});

test('verifies Cashfree amount and activates subscription through the atomic RPC', async () => {
  const h = harness();
  const calls = [];
  const response = await handleCashfreeRoute(request({ action: 'verify_checkout', orderId: 'rc_order_1' }), {
    ...h, fetchImpl: cashfreeFetch(calls), now: () => Date.parse('2026-11-25T00:00:00.000Z'),
  });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.paid, true);
  assert.equal(body.subscription.status, 'active');
  assert.equal(h.calls[0][0], 'finalize');
  assert.equal(h.calls[0][1].invoice.status, 'paid');
  assert.equal(h.calls[0][1].paymentReference, 'cf-payment-1');
});

test('verifies webhook signatures and processes webhook events idempotently', async () => {
  const h = harness();
  const raw = JSON.stringify({ type: 'PAYMENT_SUCCESS_WEBHOOK', data: { order: { order_id: 'rc_order_1' } } });
  const timestamp = '1732492800';
  const signature = createHmac('sha256', secret).update(timestamp).update(raw).digest('base64');
  const webhook = new Request('https://recruitos.test/api/billing/cashfree/webhook', {
    method: 'POST', headers: { 'x-webhook-signature': signature, 'x-webhook-timestamp': timestamp }, body: raw,
  });
  const response = await handleCashfreeRoute(webhook, { ...h, fetchImpl: cashfreeFetch([]), now: () => Date.parse('2026-11-25T00:00:00.000Z') });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).paid, true);
  assert.equal(h.calls[0][0], 'finalize');
});

test('rejects non-owner checkout requests and falls back before user migration', async () => {
  const nonOwner = harness({ actor: { ...user, isOwner: false } });
  const denied = await handleCashfreeRoute(request({ action: 'start_checkout', planId: 'growth', customerPhone: '9876543210' }), nonOwner);
  assert.equal(denied.status, 403);
  const noUsers = harness();
  noUsers.stores.readStore = async () => null;
  assert.equal(await handleCashfreeRoute(request({ action: 'start_checkout' }), noUsers), null);
});

test('rejects invalid mobile numbers and unavailable Cashfree configuration', async () => {
  const h = harness();
  const invalid = await handleCashfreeRoute(request({ action: 'start_checkout', planId: 'growth', customerPhone: '123' }), h);
  assert.equal(invalid.status, 400);
  const disabled = await handleCashfreeRoute(request({ action: 'start_checkout', planId: 'growth', customerPhone: '9876543210' }), {
    ...h, env: { RECRUITOS_TENANT_ID: tenantId },
  });
  assert.equal(disabled.status, 503);
});

test('rejects invalid Cashfree webhook signatures without contacting Cashfree', async () => {
  const h = harness();
  let called = false;
  const raw = JSON.stringify({ data: { order: { order_id: 'rc_order_1' } } });
  const response = await handleCashfreeRoute(new Request('https://recruitos.test/api/billing/cashfree/webhook', {
    method: 'POST', headers: { 'x-webhook-signature': 'invalid', 'x-webhook-timestamp': '1732492800' }, body: raw,
  }), { ...h, fetchImpl: async () => { called = true; return Response.json({}); } });
  assert.equal(response.status, 401);
  assert.equal(called, false);
});

test('rejects amount mismatches and does not activate the subscription', async () => {
  const h = harness();
  const fetchImpl = async (url) => {
    if (String(url).endsWith('/orders/rc_order_1')) return Response.json({ order_id: 'rc_order_1', order_amount: 1, order_currency: 'INR', order_status: 'PAID' });
    return Response.json([{ order_id: 'rc_order_1', payment_status: 'SUCCESS', payment_amount: 1, payment_currency: 'INR', cf_payment_id: 'cf-payment-1' }]);
  };
  const response = await handleCashfreeRoute(request({ action: 'verify_checkout', orderId: 'rc_order_1' }), { ...h, fetchImpl });
  assert.equal(response.status, 409);
  assert.equal(h.calls.length, 0);
});
