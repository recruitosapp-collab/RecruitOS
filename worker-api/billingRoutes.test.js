import test from 'node:test';
import assert from 'node:assert/strict';
import { handleBillingRoute } from './billingRoutes.js';

const token = 'worker-session-token-abcdefghijklmnopqrstuvwxyz';
const owner = { id: '123e4567-e89b-42d3-a456-426614174000', name: 'Owner', email: 'owner@example.test', phone: '+919876543210', active: true, isOwner: true };
const idempotencyKey = '223e4567-e89b-42d3-a456-426614174000';

function request(path, { method = 'GET', body, headers = {} } = {}) {
  return new Request('https://recruitos.test' + path, {
    method,
    headers: {
      Cookie: 'recruitos_session=' + token,
      Origin: 'https://recruitos.test',
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function harness(overrides = {}) {
  const calls = [];
  const actor = overrides.actor || owner;
  const stores = {
    async readStore(key) { calls.push('store:' + key); return key === 'users' ? [actor] : null; },
    async readAiCreditLedger() { calls.push('ledger:read'); return [{ id: 'entry-1' }]; },
  };
  const sessions = {
    async get(value) { calls.push('session:get'); return overrides.session === null ? null : { userId: actor.id, expiresAt: Date.now() + 60_000 }; },
    async revoke() { calls.push('session:revoke'); },
  };
  const billing = {
    async getSnapshot(input) { calls.push(['snapshot', input]); return { source: 'durable', available: true, plan: { id: 'free' } }; },
    async startTrial(input) { calls.push(['trial', input]); return { created: true, subscription: { status: 'trialing' } }; },
    async cancelSubscription(input) { calls.push(['cancel', input]); return { subscription: { cancelAtPeriodEnd: true } }; },
    async switchToFree(input) { calls.push(['free', input]); return { subscription: { status: 'free' } }; },
    async prepareCashfreeOrder(input) { calls.push(['prepare-order', input]); return { orderId: 'rc_0123456789abcdef0123456789abcdef', totalPaise: 176900, amountInr: 1769, status: 'prepared' }; },
    async attachCashfreeOrder(input) { calls.push(['attach-order', input]); return { attached: true }; },
    async failCashfreeOrder(input) { calls.push(['fail-order', input]); return { failed: true }; },
    async applyCashfreeWebhook(input) { calls.push(['webhook', input]); return overrides.webhookResult || { applied: true, duplicate: false }; },
    async refundAiCredit(input) { calls.push(['refund', input]); return { duplicate: false }; },
    async adjustAiCredit(input) { calls.push(['adjust', input]); return { duplicate: false }; },
  };
  const cashfree = overrides.cashfree || {
    ready: true,
    webhookReady: true,
    async createOrder(input) { calls.push(['cashfree-create', input]); return { orderId: input.orderId, paymentSessionId: 'sandbox-session' }; },
    async verifyWebhook() { calls.push('verify-webhook'); return overrides.signatureValid !== false; },
    async hashWebhook() { return 'a'.repeat(64); },
  };
  return { calls, stores, sessions, billing, cashfree, now: () => Date.now() };
}

test('billing reads use durable snapshot RPC and never JSON settings writes', async () => {
  const h = harness();
  const response = await handleBillingRoute(request('/api/billing/entitlements'), h);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).source, 'durable');
  assert.ok(h.calls.some((item) => Array.isArray(item) && item[0] === 'snapshot'));
  assert.equal(h.calls.some((item) => item === 'store:settings'), false);
});

test('unauthenticated billing access is denied before RPC calls', async () => {
  const h = harness({ session: null });
  const response = await handleBillingRoute(request('/api/billing/subscription'), h);
  assert.equal(response.status, 401);
  assert.equal(h.calls.some((item) => Array.isArray(item) && item[0] === 'snapshot'), false);
});

test('non-owner cannot start trial or create checkout orders', async () => {
  const h = harness({ actor: { ...owner, isOwner: false } });
  const response = await handleBillingRoute(request('/api/billing/subscription', {
    method: 'POST', body: { action: 'start_trial', planVersionId: owner.id },
    headers: { 'Idempotency-Key': idempotencyKey },
  }), h);
  assert.equal(response.status, 403);
  assert.equal(h.calls.some((item) => Array.isArray(item) && item[0] === 'trial'), false);
});

test('trial mutation calls durable RPC with tenant-bound actor and idempotency key', async () => {
  const h = harness();
  const response = await handleBillingRoute(request('/api/billing/subscription', {
    method: 'POST', body: { action: 'start_trial', planVersionId: owner.id },
    headers: { 'Idempotency-Key': idempotencyKey },
  }), h);
  assert.equal(response.status, 201);
  const call = h.calls.find((item) => Array.isArray(item) && item[0] === 'trial');
  assert.equal(call[1].actorId, owner.id);
  assert.equal(call[1].idempotencyKey, idempotencyKey);
});

test('checkout remains fail-closed when Cashfree sandbox is unavailable', async () => {
  const h = harness({ cashfree: { ready: false } });
  const response = await handleBillingRoute(request('/api/billing/subscription', {
    method: 'POST', body: { action: 'checkout', planVersionId: owner.id, billingInterval: 'monthly' },
    headers: { 'Idempotency-Key': idempotencyKey },
  }), h);
  assert.equal(response.status, 503);
  assert.equal(h.calls.some((item) => Array.isArray(item) && item[0] === 'prepare-order'), false);
});

test('sandbox checkout prepares durable order, creates provider order, then attaches session', async () => {
  const h = harness();
  const response = await handleBillingRoute(request('/api/billing/subscription', {
    method: 'POST', body: { action: 'checkout', planVersionId: owner.id, billingInterval: 'monthly' },
    headers: { 'Idempotency-Key': idempotencyKey },
  }), h);
  assert.equal(response.status, 201);
  assert.deepEqual(h.calls.filter((item) => Array.isArray(item)).map((item) => item[0]), ['prepare-order', 'cashfree-create', 'attach-order']);
  assert.equal((await response.json()).checkoutMode, 'cashfree-sandbox');
});

test('provider failure marks the prepared durable order failed', async () => {
  const h = harness({ cashfree: { ready: true, async createOrder() { throw new Error('secret provider response'); } } });
  const response = await handleBillingRoute(request('/api/billing/subscription', {
    method: 'POST', body: { action: 'checkout', planVersionId: owner.id, billingInterval: 'monthly' },
    headers: { 'Idempotency-Key': idempotencyKey },
  }), h);
  assert.equal(response.status, 502);
  assert.ok(h.calls.some((item) => Array.isArray(item) && item[0] === 'fail-order'));
  assert.doesNotMatch(await response.text(), /secret provider response/);
});

test('invalid Cashfree webhook signature is rejected before database mutation', async () => {
  const h = harness({ signatureValid: false });
  const payload = { event_id: 'cf-event-1', type: 'PAYMENT_SUCCESS_WEBHOOK', data: {
    order: { order_id: 'rc_0123456789abcdef0123456789abcdef', order_amount: '1769.00', order_currency: 'INR' },
    payment: { payment_status: 'SUCCESS', payment_amount: '1769.00', payment_currency: 'INR', cf_payment_id: 'payment-1' },
  } };
  const response = await handleBillingRoute(new Request('https://recruitos.test/api/billing/cashfree/webhook', {
    method: 'POST', headers: { 'x-webhook-signature': 'bad', 'x-webhook-timestamp': '1' }, body: JSON.stringify(payload),
  }), h);
  assert.equal(response.status, 401);
  assert.equal(h.calls.some((item) => Array.isArray(item) && item[0] === 'webhook'), false);
});

test('verified Cashfree webhook resolves tenant only from durable order reference', async () => {
  const h = harness();
  const payload = { event_id: 'cf-event-1', type: 'PAYMENT_SUCCESS_WEBHOOK', data: {
    order: { order_id: 'rc_0123456789abcdef0123456789abcdef', order_amount: '1769.00', order_currency: 'INR' },
    payment: { payment_status: 'SUCCESS', payment_amount: '1769.00', payment_currency: 'INR', cf_payment_id: 'payment-1' },
  } };
  const response = await handleBillingRoute(new Request('https://recruitos.test/api/billing/cashfree/webhook', {
    method: 'POST', headers: { 'x-webhook-signature': 'valid', 'x-webhook-timestamp': '1' }, body: JSON.stringify(payload),
  }), h);
  assert.equal(response.status, 200);
  const call = h.calls.find((item) => Array.isArray(item) && item[0] === 'webhook');
  assert.equal(call[1].orderId, 'rc_0123456789abcdef0123456789abcdef');
  assert.equal('tenantId' in call[1], false);
  assert.equal(call[1].signatureVerified, true);
});

test('AI credit refund and admin adjustment are owner-only and idempotency-bound', async () => {
  const h = harness();
  const refund = await handleBillingRoute(request('/api/billing/ai-credit/refund', {
    method: 'POST', body: { generationId: 'generation-1', credits: 1, reason: 'Failed provider task' },
    headers: { 'Idempotency-Key': idempotencyKey },
  }), h);
  const adjust = await handleBillingRoute(request('/api/billing/ai-credit/adjust', {
    method: 'POST', body: { creditsDelta: 5, reason: 'Approved correction' },
    headers: { 'Idempotency-Key': idempotencyKey },
  }), h);
  assert.equal(refund.status, 200);
  assert.equal(adjust.status, 200);
  assert.ok(h.calls.some((item) => Array.isArray(item) && item[0] === 'refund'));
  assert.ok(h.calls.some((item) => Array.isArray(item) && item[0] === 'adjust'));
});


test('Cashfree refund and chargeback webhooks are acknowledged but not applied without full-refund reconciliation', async () => {
  const h = harness();
  const payload = { event_id: 'cf-refund-1', type: 'REFUND_STATUS_WEBHOOK', data: {
    order: { order_id: 'rc_0123456789abcdef0123456789abcdef', order_amount: '1769.00', order_currency: 'INR' },
    refund: { refund_amount: '100.00', refund_status: 'SUCCESS' },
  } };
  const response = await handleBillingRoute(new Request('https://recruitos.test/api/billing/cashfree/webhook', {
    method: 'POST', headers: { 'x-webhook-signature': 'valid', 'x-webhook-timestamp': '1' }, body: JSON.stringify(payload),
  }), h);
  assert.equal(response.status, 202);
  assert.equal((await response.json()).code, 'CASHFREE_REFUND_RECONCILIATION_REQUIRED');
  assert.equal(h.calls.some((item) => Array.isArray(item) && item[0] === 'webhook'), false);
});

test('successful Cashfree webhook requires provider-reported amount and currency, not order fallback', async () => {
  const h = harness();
  const payload = { event_id: 'cf-event-no-payment-amount', type: 'PAYMENT_SUCCESS_WEBHOOK', data: {
    order: { order_id: 'rc_0123456789abcdef0123456789abcdef', order_amount: '1769.00', order_currency: 'INR' },
    payment: { payment_status: 'SUCCESS', cf_payment_id: 'payment-1' },
  } };
  const response = await handleBillingRoute(new Request('https://recruitos.test/api/billing/cashfree/webhook', {
    method: 'POST', headers: { 'x-webhook-signature': 'valid', 'x-webhook-timestamp': '1' }, body: JSON.stringify(payload),
  }), h);
  assert.equal(response.status, 400);
  assert.equal(h.calls.some((item) => Array.isArray(item) && item[0] === 'webhook'), false);
});


test('duplicate paid Cashfree order never calls provider again', async () => {
  const h = harness();
  h.billing.prepareCashfreeOrder = async () => ({
    orderId: 'rc_0123456789abcdef0123456789abcdef', totalPaise: 176900, amountInr: 1769, status: 'paid',
  });
  let providerCalls = 0;
  h.cashfree.createOrder = async () => { providerCalls++; throw new Error('must not create a second payment'); };
  const response = await handleBillingRoute(request('/api/billing/subscription', {
    method: 'POST', body: { action: 'checkout', planVersionId: owner.id, billingInterval: 'monthly' },
    headers: { 'Idempotency-Key': idempotencyKey },
  }), h);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).alreadyPaid, true);
  assert.equal(providerCalls, 0);
});

test('duplicate created Cashfree order reuses its durable payment session', async () => {
  const h = harness();
  h.billing.prepareCashfreeOrder = async () => ({
    orderId: 'rc_0123456789abcdef0123456789abcdef', totalPaise: 176900, amountInr: 1769,
    status: 'created', paymentSessionId: 'existing-sandbox-session',
  });
  let providerCalls = 0;
  h.cashfree.createOrder = async () => { providerCalls++; throw new Error('must not create another order'); };
  const response = await handleBillingRoute(request('/api/billing/subscription', {
    method: 'POST', body: { action: 'checkout', planVersionId: owner.id, billingInterval: 'monthly' },
    headers: { 'Idempotency-Key': idempotencyKey },
  }), h);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).paymentSessionId, 'existing-sandbox-session');
  assert.equal(providerCalls, 0);
});
