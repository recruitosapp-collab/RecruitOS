import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { handleBillingLifecycleRoute } from './billingLifecycleRoutes.js';

const owner = { id: 'owner-1', active: true, isOwner: true, name: 'Workspace Owner', email: 'owner@example.test' };
const sessions = { get: async (token) => token === 'valid' ? { userId: owner.id, expiresAt: Date.now() + 60000 } : null };
const stores = { readStore: async (name) => name === 'users' ? [owner] : [] };
const request = (path, method = 'GET', body, headers = {}) => new Request('https://api.example.test' + path, {
  method,
  headers: {
    ...(method !== 'GET' ? { 'Content-Type': 'application/json' } : {}),
    origin: 'https://api.example.test',
    cookie: 'recruitos_session=valid',
    ...headers,
  },
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});
const baseBilling = () => ({
  reconcileExpiry: async () => ({ ok: true, changed: false }),
  readSubscription: async () => ({ available: true, subscription: { status: 'free' } }),
  startTrial: async (input) => ({ ok: true, ...input }),
  switchFree: async (input) => ({ ok: true, ...input }),
  cancel: async (input) => ({ ok: true, ...input }),
  createOrderIntent: async () => ({ orderId: 'rco_123e4567-e89b-42d3-a456-426614174000', amountPaise: 176900, currency: 'INR' }),
  attachProviderOrder: async () => ({ ok: true }),
  resolveWebhookOrder: async () => ({ found: true, tenantId: '123e4567-e89b-42d3-a456-426614174000', orderId: 'rco_123e4567-e89b-42d3-a456-426614174000', amountPaise: 176900, currency: 'INR', providerOrderId: '778899', status: 'provider_created' }),
  applyPaymentEvent: async (input) => ({ ok: true, duplicate: false, outcome: 'applied', input }),
});

test('non-billing paths are not handled', async () => {
  assert.equal(await handleBillingLifecycleRoute(request('/api/other'), {}), null);
});

test('subscription GET reconciles expiry before reading durable state', async () => {
  const order = [];
  const billing = baseBilling();
  billing.reconcileExpiry = async () => { order.push('reconcile'); };
  billing.readSubscription = async () => { order.push('read'); return { available: true, subscription: { status: 'free' } }; };
  const response = await handleBillingLifecycleRoute(request('/api/billing/subscription'), { sessions, stores, billing });
  assert.equal(response.status, 200);
  assert.deepEqual(order, ['reconcile', 'read']);
});

test('subscription mutations require an explicit same-origin Origin header before billing writes', async () => {
  let mutations = 0;
  const billing = baseBilling();
  billing.cancel = async () => { mutations += 1; return { ok: true }; };
  const missingOrigin = new Request('https://api.example.test/api/billing/subscription', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', cookie: 'recruitos_session=valid', 'Idempotency-Key': 'cancel-origin-01' },
    body: JSON.stringify({ action: 'cancel', cancelAtPeriodEnd: false }),
  });
  const missing = await handleBillingLifecycleRoute(missingOrigin, { sessions, stores, billing });
  assert.equal(missing.status, 403);
  assert.equal(mutations, 0);

  const crossOrigin = await handleBillingLifecycleRoute(request('/api/billing/subscription', 'POST', {
    action: 'cancel', cancelAtPeriodEnd: false,
  }, { origin: 'https://evil.example.test', 'Idempotency-Key': 'cancel-origin-02' }), { sessions, stores, billing });
  assert.equal(crossOrigin.status, 403);
  assert.equal(mutations, 0);
});

test('subscription mutation requires an owner session', async () => {
  const noSession = await handleBillingLifecycleRoute(new Request('https://api.example.test/api/billing/subscription', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'trial-0001', origin: 'https://api.example.test' }, body: JSON.stringify({ action: 'start_trial', planVersionId: '123e4567-e89b-42d3-a456-426614174000' }) }), { sessions, stores, billing: baseBilling() });
  assert.equal(noSession.status, 401);
  const notOwnerStores = { readStore: async () => [{ ...owner, isOwner: false }] };
  const notOwner = await handleBillingLifecycleRoute(request('/api/billing/subscription', 'POST', { action: 'cancel', cancelAtPeriodEnd: false }, { 'Idempotency-Key': 'cancel-0001' }), { sessions, stores: notOwnerStores, billing: baseBilling() });
  assert.equal(notOwner.status, 403);
});

test('trial and cancellation actions use durable RPC adapters and idempotency keys', async () => {
  const billing = baseBilling();
  const trial = await handleBillingLifecycleRoute(request('/api/billing/subscription', 'POST', {
    action: 'start_trial', planVersionId: '123e4567-e89b-42d3-a456-426614174000',
  }, { 'Idempotency-Key': 'trial-0001' }), { sessions, stores, billing });
  assert.equal(trial.status, 200);
  assert.equal((await trial.json()).actorId, owner.id);
  const cancel = await handleBillingLifecycleRoute(request('/api/billing/subscription', 'POST', {
    action: 'cancel', cancelAtPeriodEnd: true,
  }, { 'Idempotency-Key': 'cancel-0001' }), { sessions, stores, billing });
  assert.equal(cancel.status, 200);
  assert.equal((await cancel.json()).cancelAtPeriodEnd, true);
});

test('AI credit top-up checkout uses a durable package snapshot and never accepts a browser amount', async () => {
  const order = [];
  const billing = baseBilling();
  billing.createAiCreditTopupIntent = async (input) => {
    order.push(['intent', input]);
    return {
      orderId: 'rco_123e4567-e89b-42d3-a456-426614174000',
      amountPaise: 12345, currency: 'INR', credits: 250, validityDays: 90,
    };
  };
  billing.attachAiCreditTopupProviderOrder = async (input) => { order.push(['attach', input]); return { ok: true }; };
  let providerInput;
  const provider = {
    orderReady: true,
    createOrder: async (input) => {
      providerInput = input;
      return { providerOrderId: '778899', paymentSessionId: 'sandbox-topup-session' };
    },
  };
  const response = await handleBillingLifecycleRoute(request('/api/billing/subscription', 'POST', {
    action: 'ai_credit_topup', packageVersionId: '123e4567-e89b-42d3-a456-426614174000',
    customerPhone: '9876543210', amountPaise: 1, credits: 1,
  }, { 'Idempotency-Key': 'topup-route-001' }), {
    sessions, stores, billing, provider,
    env: {
      RECRUITOS_BILLING_RETURN_URL: 'https://app.example.test/return?order_id={order_id}',
      RECRUITOS_BILLING_WEBHOOK_URL: 'https://api.example.test/api/billing/cashfree/webhook',
    },
  });
  assert.equal(response.status, 201);
  const result = await response.json();
  assert.equal(result.amountPaise, 12345);
  assert.equal(result.credits, 250);
  assert.equal(result.validityDays, 90);
  assert.equal(providerInput.amountPaise, 12345);
  assert.equal(providerInput.orderPurpose, 'ai_credit_topup');
  assert.equal(order[0][0], 'intent');
  assert.equal(order[1][0], 'attach');
});

test('AI credit top-up fails closed before creating an intent without Cashfree sandbox readiness', async () => {
  let intentCalls = 0;
  const billing = baseBilling();
  billing.createAiCreditTopupIntent = async () => { intentCalls += 1; return {}; };
  const response = await handleBillingLifecycleRoute(request('/api/billing/subscription', 'POST', {
    action: 'ai_credit_topup', packageVersionId: '123e4567-e89b-42d3-a456-426614174000',
    customerPhone: '9876543210',
  }, { 'Idempotency-Key': 'topup-route-002' }), {
    sessions, stores, billing, provider: { orderReady: false },
    env: {
      RECRUITOS_BILLING_RETURN_URL: 'https://app.example.test/return?order_id={order_id}',
      RECRUITOS_BILLING_WEBHOOK_URL: 'https://api.example.test/api/billing/cashfree/webhook',
    },
  });
  assert.equal(response.status, 503);
  assert.equal(intentCalls, 0);
});

test('verified Cashfree top-up webhook uses the top-up settlement RPC, not subscription mutation', async () => {
  const billing = baseBilling();
  let topupApplied = null;
  let subscriptionApplied = 0;
  billing.resolveWebhookOrder = async () => ({
    found: true, orderKind: 'ai_credit_topup',
    tenantId: '123e4567-e89b-42d3-a456-426614174000',
    orderId: 'rco_123e4567-e89b-42d3-a456-426614174000',
    amountPaise: 12345, currency: 'INR', providerOrderId: '778899', status: 'provider_created',
  });
  billing.applyPaymentEvent = async () => { subscriptionApplied += 1; return {}; };
  billing.applyAiCreditTopupPaymentEvent = async (input) => {
    topupApplied = input;
    return { ok: true, duplicate: false, outcome: 'ai_credits_granted' };
  };
  const event = { type: 'PAYMENT_SUCCESS_WEBHOOK', data: {
    order: { order_id: 'rco_123e4567-e89b-42d3-a456-426614174000', cf_order_id: '778899', order_currency: 'INR' },
    payment: { cf_payment_id: 'topup-payment-1', payment_amount: 123.45, payment_currency: 'INR', payment_status: 'SUCCESS' },
  } };
  const response = await handleBillingLifecycleRoute(request('/api/billing/cashfree/webhook', 'POST', event, {
    'x-webhook-signature': 'valid', 'x-webhook-timestamp': '1700000000',
  }), {
    billing,
    provider: {
      webhookReady: true, orderReady: true,
      verifyWebhook: async () => true,
      verifyPayment: async () => ({ ok: true, paid: true }),
    },
    cryptoImpl: webcrypto,
  });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).outcome, 'ai_credits_granted');
  assert.equal(topupApplied.tenantId, '123e4567-e89b-42d3-a456-426614174000');
  assert.equal(topupApplied.amountPaise, 12345);
  assert.equal(subscriptionApplied, 0);
});

test('checkout fails closed before creating an order intent when sandbox provider is unavailable', async () => {
  let intentCalls = 0;
  const billing = baseBilling();
  billing.createOrderIntent = async () => { intentCalls += 1; return {}; };
  const response = await handleBillingLifecycleRoute(request('/api/billing/subscription', 'POST', {
    action: 'checkout', planVersionId: '123e4567-e89b-42d3-a456-426614174000',
    billingInterval: 'monthly', customerPhone: '9876543210',
  }, { 'Idempotency-Key': 'checkout-001' }), {
    sessions, stores, billing, provider: { orderReady: false },
    env: { RECRUITOS_BILLING_RETURN_URL: 'https://app.example.test/return', RECRUITOS_BILLING_WEBHOOK_URL: 'https://api.example.test/api/billing/cashfree/webhook' },
  });
  assert.equal(response.status, 503);
  assert.equal(intentCalls, 0);
});

test('checkout amount comes only from durable order intent and attaches provider order', async () => {
  const order = [];
  const billing = baseBilling();
  billing.createOrderIntent = async (input) => { order.push(['intent', input]); return { orderId: 'rco_123e4567-e89b-42d3-a456-426614174000', amountPaise: 176900, currency: 'INR' }; };
  billing.attachProviderOrder = async (input) => { order.push(['attach', input]); return { ok: true }; };
  let providerInput;
  const provider = { orderReady: true, createOrder: async (input) => { providerInput = input; return { providerOrderId: '778899', paymentSessionId: 'sandbox-session' }; } };
  const response = await handleBillingLifecycleRoute(request('/api/billing/subscription', 'POST', {
    action: 'checkout', planVersionId: '123e4567-e89b-42d3-a456-426614174000',
    billingInterval: 'monthly', customerPhone: '9876543210', amountPaise: 1,
  }, { 'Idempotency-Key': 'checkout-002' }), {
    sessions, stores, billing, provider,
    env: { RECRUITOS_BILLING_RETURN_URL: 'https://app.example.test/return', RECRUITOS_BILLING_WEBHOOK_URL: 'https://api.example.test/api/billing/cashfree/webhook' },
  });
  assert.equal(response.status, 201);
  const result = await response.json();
  assert.equal(result.amountPaise, 176900);
  assert.equal(result.paymentSessionId, 'sandbox-session');
  assert.equal(providerInput.amountPaise, 176900);
  assert.equal(order[0][0], 'intent');
  assert.equal(order[1][0], 'attach');
});

test('invalid webhook signature is rejected before database order resolution', async () => {
  let calls = 0;
  const billing = baseBilling();
  billing.resolveWebhookOrder = async () => { calls += 1; return { found: false }; };
  const response = await handleBillingLifecycleRoute(request('/api/billing/cashfree/webhook', 'POST', {
    type: 'PAYMENT_SUCCESS', data: {},
  }, { 'x-webhook-signature': 'bad', 'x-webhook-timestamp': '1700000000' }), {
    billing, provider: { webhookReady: true, orderReady: true, verifyWebhook: async () => false, verifyPayment: async () => ({ ok: true, paid: true }) },
  });
  assert.equal(response.status, 401);
  assert.equal(calls, 0);
});

test('verified Cashfree success resolves tenant from durable order and applies idempotently', async () => {
  const billing = baseBilling();
  let applied;
  billing.applyPaymentEvent = async (input) => { applied = input; return { ok: true, duplicate: false, outcome: 'applied' }; };
  const event = {
    type: 'PAYMENT_SUCCESS',
    data: {
      order: { order_id: 'rco_123e4567-e89b-42d3-a456-426614174000', cf_order_id: 778899, order_currency: 'INR' },
      payment: { cf_payment_id: 98765, payment_amount: 1769, payment_currency: 'INR', payment_status: 'SUCCESS' },
    },
  };
  const response = await handleBillingLifecycleRoute(request('/api/billing/cashfree/webhook', 'POST', event, {
    'x-webhook-signature': 'valid', 'x-webhook-timestamp': '1700000000',
  }), {
    billing, provider: { webhookReady: true, orderReady: true, verifyWebhook: async () => true, verifyPayment: async () => ({ ok: true, paid: true }) }, cryptoImpl: webcrypto,
  });
  assert.equal(response.status, 200);
  assert.equal(applied.tenantId, '123e4567-e89b-42d3-a456-426614174000');
  assert.equal(applied.amountPaise, 176900);
  assert.equal(applied.paymentId, '98765');
  assert.equal(applied.eventType, 'PAYMENT_SUCCESS');
  assert.match(applied.payloadSha256, /^[0-9a-f]{64}$/);
});

test('webhook amount or provider-order mismatch never reaches payment mutation', async () => {
  let calls = 0;
  const billing = baseBilling();
  billing.resolveWebhookOrder = async () => ({ found: true, tenantId: '123e4567-e89b-42d3-a456-426614174000', amountPaise: 176900, currency: 'INR', providerOrderId: 'different' });
  billing.applyPaymentEvent = async () => { calls += 1; return {}; };
  const event = { type: 'PAYMENT_SUCCESS', data: {
    order: { order_id: 'rco_123e4567-e89b-42d3-a456-426614174000', cf_order_id: '778899', order_currency: 'INR' },
    payment: { cf_payment_id: 'p1', payment_amount: 1769, payment_currency: 'INR', payment_status: 'SUCCESS' },
  } };
  const response = await handleBillingLifecycleRoute(request('/api/billing/cashfree/webhook', 'POST', event, {
    'x-webhook-signature': 'valid', 'x-webhook-timestamp': '1700000000',
  }), { billing, provider: { webhookReady: true, orderReady: true, verifyWebhook: async () => true, verifyPayment: async () => ({ ok: true, paid: true }) }, cryptoImpl: webcrypto });
  assert.equal(response.status, 409);
  assert.equal(calls, 0);
});

test('unsupported signed webhook events are acknowledged without database mutation', async () => {
  let calls = 0;
  const billing = baseBilling();
  billing.resolveWebhookOrder = async () => { calls += 1; return { found: false }; };
  const response = await handleBillingLifecycleRoute(request('/api/billing/cashfree/webhook', 'POST', { type: 'REFUND_STATUS', data: {} }, {
    'x-webhook-signature': 'valid', 'x-webhook-timestamp': '1700000000',
  }), { billing, provider: { webhookReady: true, orderReady: true, verifyWebhook: async () => true, verifyPayment: async () => ({ ok: true, paid: true }) } });
  assert.equal(response.status, 202);
  assert.equal(calls, 0);
});

test('cookie-authenticated billing routes reject cross-origin requests', async () => {
  const response = await handleBillingLifecycleRoute(request('/api/billing/subscription', 'POST', {
    action: 'cancel', cancelAtPeriodEnd: false,
  }, { 'Idempotency-Key': 'cancel-evil1', origin: 'https://evil.example.test' }), {
    sessions, stores, billing: baseBilling(),
  });
  assert.equal(response.status, 403);
});

test('Cashfree webhook rejects fractional-paise amounts and missing provider order identity', async () => {
  let calls = 0;
  const billing = baseBilling();
  billing.resolveWebhookOrder = async () => { calls += 1; return { found: true, tenantId: '123e4567-e89b-42d3-a456-426614174000', orderId: 'rco_123e4567-e89b-42d3-a456-426614174000', amountPaise: 176900, currency: 'INR', providerOrderId: null }; };
  const event = { type: 'PAYMENT_SUCCESS', data: {
    order: { order_id: 'rco_123e4567-e89b-42d3-a456-426614174000', order_currency: 'INR' },
    payment: { cf_payment_id: 'p2', payment_amount: 1769.001, payment_currency: 'INR', payment_status: 'SUCCESS' },
  } };
  const response = await handleBillingLifecycleRoute(request('/api/billing/cashfree/webhook', 'POST', event, {
    'x-webhook-signature': 'valid', 'x-webhook-timestamp': '1700000000',
  }), { billing, provider: { webhookReady: true, orderReady: true, verifyWebhook: async () => true, verifyPayment: async () => ({ ok: true, paid: true }) }, cryptoImpl: webcrypto });
  assert.equal(response.status, 400);
  assert.equal(calls, 0);
});

test('signed webhook is not settled until provider order/payment API verification passes', async () => {
  let applied = 0;
  const billing = baseBilling();
  billing.applyPaymentEvent = async () => { applied += 1; return { ok: true }; };
  const event = { type: 'PAYMENT_SUCCESS', data: {
    order: { order_id: 'rco_123e4567-e89b-42d3-a456-426614174000', cf_order_id: 778899, order_currency: 'INR' },
    payment: { cf_payment_id: '98765', payment_amount: 1769, payment_currency: 'INR', payment_status: 'SUCCESS' },
  } };
  const response = await handleBillingLifecycleRoute(request('/api/billing/cashfree/webhook', 'POST', event, {
    'x-webhook-signature': 'valid', 'x-webhook-timestamp': '1700000000',
  }), {
    billing,
    provider: { webhookReady: true, orderReady: true, verifyWebhook: async () => true, verifyPayment: async () => ({ ok: false, code: 'MULTIPLE_SUCCESS_PAYMENTS' }) },
    cryptoImpl: webcrypto,
  });
  assert.equal(response.status, 409);
  assert.equal(applied, 0);
});

test('signed success webhook remains pending until Cashfree order status becomes PAID', async () => {
  let applied = 0;
  const billing = baseBilling();
  billing.applyPaymentEvent = async () => { applied += 1; return { ok: true }; };
  const event = { type: 'PAYMENT_SUCCESS', data: {
    order: { order_id: 'rco_123e4567-e89b-42d3-a456-426614174000', cf_order_id: 778899, order_currency: 'INR' },
    payment: { cf_payment_id: '98765', payment_amount: 1769, payment_currency: 'INR', payment_status: 'SUCCESS' },
  } };
  const response = await handleBillingLifecycleRoute(request('/api/billing/cashfree/webhook', 'POST', event, {
    'x-webhook-signature': 'valid', 'x-webhook-timestamp': '1700000000',
  }), {
    billing,
    provider: { webhookReady: true, orderReady: true, verifyWebhook: async () => true, verifyPayment: async () => ({ ok: true, paid: false, pending: true, paymentStatus: 'SUCCESS' }) },
    cryptoImpl: webcrypto,
  });
  assert.equal(response.status, 503);
  assert.equal(applied, 0);
});

test('verified webhook remains compatible when Cashfree omits cf_order_id from webhook payload', async () => {
  let applied = 0;
  const billing = baseBilling();
  billing.applyPaymentEvent = async () => { applied += 1; return { ok: true, outcome: 'applied' }; };
  const event = { type: 'PAYMENT_SUCCESS', data: {
    order: { order_id: 'rco_123e4567-e89b-42d3-a456-426614174000', order_currency: 'INR' },
    payment: { cf_payment_id: '98765', payment_amount: 1769, payment_currency: 'INR', payment_status: 'SUCCESS' },
  } };
  const response = await handleBillingLifecycleRoute(request('/api/billing/cashfree/webhook', 'POST', event, {
    'x-webhook-signature': 'valid', 'x-webhook-timestamp': '1700000000',
  }), {
    billing,
    provider: { webhookReady: true, orderReady: true, verifyWebhook: async () => true, verifyPayment: async () => ({ ok: true, paid: true }) },
    cryptoImpl: webcrypto,
  });
  assert.equal(response.status, 200);
  assert.equal(applied, 1);
});

test('billing and webhook bodies are bounded before JSON/HMAC processing', async () => {
  let verified = 0;
  const hugeWebhook = new Request('https://api.example.test/api/billing/cashfree/webhook', {
    method: 'POST', headers: { 'x-webhook-signature': 'valid', 'x-webhook-timestamp': '1700000000' },
    body: 'x'.repeat(131073),
  });
  const webhookResponse = await handleBillingLifecycleRoute(hugeWebhook, {
    billing: baseBilling(),
    provider: { webhookReady: true, orderReady: true, verifyWebhook: async () => { verified += 1; return true; }, verifyPayment: async () => ({ ok: true, paid: true }) },
  });
  assert.equal(webhookResponse.status, 413);
  assert.equal(verified, 0);

  const hugeSubscription = new Request('https://api.example.test/api/billing/subscription', {
    method: 'POST', headers: { cookie: 'recruitos_session=valid', origin: 'https://api.example.test', 'Content-Type': 'application/json' },
    body: 'x'.repeat(16385),
  });
  const subscriptionResponse = await handleBillingLifecycleRoute(hugeSubscription, { sessions, stores, billing: baseBilling() });
  assert.equal(subscriptionResponse.status, 413);
});

test('webhook retries while durable provider order attachment is incomplete', async () => {
  let verified = 0;
  const billing = baseBilling();
  billing.resolveWebhookOrder = async () => ({ found: true, tenantId: '123e4567-e89b-42d3-a456-426614174000', orderId: 'rco_123e4567-e89b-42d3-a456-426614174000', amountPaise: 176900, currency: 'INR', providerOrderId: null, status: 'intent' });
  const event = { type: 'PAYMENT_SUCCESS', data: {
    order: { order_id: 'rco_123e4567-e89b-42d3-a456-426614174000', order_currency: 'INR' },
    payment: { cf_payment_id: '98765', payment_amount: 1769, payment_currency: 'INR', payment_status: 'SUCCESS' },
  } };
  const response = await handleBillingLifecycleRoute(request('/api/billing/cashfree/webhook', 'POST', event, {
    'x-webhook-signature': 'valid', 'x-webhook-timestamp': '1700000000',
  }), {
    billing,
    provider: { webhookReady: true, orderReady: true, verifyWebhook: async () => true, verifyPayment: async () => { verified += 1; return { ok: true, paid: true }; } },
    cryptoImpl: webcrypto,
  });
  assert.equal(response.status, 503);
  assert.equal(verified, 0);
});


const billingReadSnapshot = (overrides = {}) => ({
  available: true,
  subscriptionAvailable: true,
  entitlementActive: true,
  subscription: { status: 'trialing', planVersionId: '123e4567-e89b-42d3-a456-426614174000', revision: 3 },
  plan: { id: '123e4567-e89b-42d3-a456-426614174000', name: 'Growth', status: 'active', version: 2, entitlements: { aiAssistant: true } },
  aiCredits: {
    month: '2026-11', includedCredits: 100, usedCredits: 12, remainingIncludedCredits: 88,
    byTask: { jd: 8, email: 4 }, updatedAt: '2026-11-28T00:00:00Z',
    bucketBalances: { included: 88, purchased: null, admin: null, unmetered: null }, enforcementEnabled: true,
  },
  entries: [{ id: 'entry-1', entryType: 'usage', bucket: 'included', creditsDelta: -12 }],
  totalEntries: 1,
  ...overrides,
});

test('entitlements GET returns only the durable plan-versioned subscription and AI usage projection', async () => {
  let readInput;
  const billing = baseBilling();
  billing.readBillingSnapshot = async (input) => { readInput = input; return billingReadSnapshot(); };
  const response = await handleBillingLifecycleRoute(request('/api/billing/entitlements'), { sessions, stores, billing });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.plan.version, 2);
  assert.equal(result.entitlements.aiAssistant, true);
  assert.equal(result.aiCredits.limit, 100);
  assert.equal(result.aiCredits.used, 12);
  assert.equal(result.aiCredits.remaining, 88);
  assert.equal(result.usage.aiCredits, 12);
  assert.deepEqual(readInput, { actorId: owner.id, limit: 1 });
});

test('entitlements GET fails closed when no published plan-versioned subscription exists', async () => {
  const billing = baseBilling();
  billing.readBillingSnapshot = async () => billingReadSnapshot({ subscriptionAvailable: false, subscription: null, plan: null });
  const response = await handleBillingLifecycleRoute(request('/api/billing/entitlements'), { sessions, stores, billing });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, 'SUBSCRIPTION_NOT_PROVISIONED');
});

test('AI ledger GET returns tenant-scoped entries and a bounded summary even before subscription provisioning', async () => {
  let readInput;
  const billing = baseBilling();
  billing.readBillingSnapshot = async (input) => {
    readInput = input;
    return billingReadSnapshot({ subscriptionAvailable: false, subscription: null, plan: null });
  };
  const response = await handleBillingLifecycleRoute(request('/api/billing/ai-ledger?limit=20'), { sessions, stores, billing });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.entries.length, 1);
  assert.equal(result.summary.usedCredits, 12);
  assert.equal(result.totalEntries, 1);
  assert.deepEqual(readInput, { actorId: owner.id, limit: 20 });
});

test('AI ledger writes remain unsupported and return 405 from the read handler', async () => {
  const response = await handleBillingLifecycleRoute(request('/api/billing/ai-ledger', 'POST', {}), { sessions, stores, billing: baseBilling() });
  assert.equal(response.status, 405);
});


test('entitlements GET reconciles expiry before reading and rejects inactive subscription access', async () => {
  const order = [];
  const billing = baseBilling();
  billing.reconcileExpiry = async () => { order.push('reconcile'); };
  billing.readBillingSnapshot = async () => {
    order.push('read');
    return billingReadSnapshot({
      entitlementActive: false,
      subscription: { status: 'expired', revision: 4 },
    });
  };
  const response = await handleBillingLifecycleRoute(request('/api/billing/entitlements'), { sessions, stores, billing });
  assert.equal(response.status, 402);
  assert.equal((await response.json()).code, 'SUBSCRIPTION_NOT_ACTIVE');
  assert.deepEqual(order, ['reconcile', 'read']);
});


test('legacy switch_to_free and start_checkout aliases use only versioned durable RPCs', async () => {
  const planVersionId = '123e4567-e89b-42d3-a456-426614174000';
  let freeInput;
  const billing = baseBilling();
  billing.switchFree = async (input) => { freeInput = input; return { status: 'free', revision: 4 }; };
  const free = await handleBillingLifecycleRoute(request('/api/billing/subscription', 'POST', {
    action: 'switch_to_free', planVersionId,
  }), { sessions, stores, billing });
  assert.equal(free.status, 200);
  assert.equal(freeInput.planVersionId, planVersionId);
  assert.equal(freeInput.actorId, owner.id);

  let orderInput;
  const checkoutBilling = baseBilling();
  checkoutBilling.createOrderIntent = async (input) => {
    orderInput = input;
    return { orderId: 'rc-test-order-1', amountPaise: 14900, currency: 'INR' };
  };
  checkoutBilling.attachProviderOrder = async () => ({ attached: true });
  const checkout = await handleBillingLifecycleRoute(request('/api/billing/subscription', 'POST', {
    action: 'start_checkout', planVersionId, billingInterval: 'monthly', customerPhone: '+919876543210',
  }), {
    sessions, stores, billing: checkoutBilling,
    provider: { orderReady: true, createOrder: async () => ({ providerOrderId: 'cf-test-order-1', paymentSessionId: 'session-test' }) },
    env: { RECRUITOS_BILLING_RETURN_URL: 'https://recruitos.example.test/billing/return?order_id={order_id}', RECRUITOS_BILLING_WEBHOOK_URL: 'https://recruitos.example.test/api/billing/cashfree/webhook' },
  });
  assert.equal(checkout.status, 201);
  assert.equal(orderInput.planVersionId, planVersionId);
});

test('legacy plan actions require immutable plan-version IDs', async () => {
  let calls = 0;
  const billing = baseBilling();
  billing.startTrial = async () => { calls += 1; return { ok: true }; };
  billing.switchFree = async () => { calls += 1; return { ok: true }; };
  billing.createOrderIntent = async () => { calls += 1; return { orderId: 'x', amountPaise: 1, currency: 'INR' }; };
  for (const action of ['start_trial', 'switch_to_free', 'start_checkout']) {
    const response = await handleBillingLifecycleRoute(request('/api/billing/subscription', 'POST', { action, planId: 'growth' }), {
      sessions, stores, billing, provider: { orderReady: false },
    });
    assert.equal(response.status, 400);
    assert.ok(['PLAN_VERSION_REQUIRED', 'FREE_PLAN_VERSION_REQUIRED'].includes((await response.clone().json()).code));
  }
  assert.equal(calls, 0);
});

test('client verify_checkout and paid change_plan never settle payments or bypass Cashfree webhook verification', async () => {
  let calls = 0;
  const billing = baseBilling();
  billing.readSubscription = async () => { calls += 1; return { available: true }; };
  const verify = await handleBillingLifecycleRoute(request('/api/billing/subscription', 'POST', { action: 'verify_checkout', orderId: 'rc-test-order-1' }), { sessions, stores, billing });
  assert.equal(verify.status, 409);
  assert.equal((await verify.json()).code, 'PAYMENT_VERIFICATION_SERVER_ONLY');
  const change = await handleBillingLifecycleRoute(request('/api/billing/subscription', 'POST', { action: 'change_plan', planId: 'growth' }), { sessions, stores, billing });
  assert.equal(change.status, 409);
  assert.equal((await change.json()).code, 'PAID_PLAN_CHANGE_REQUIRES_CHECKOUT');
  assert.equal(calls, 0);
});


test('Cashfree documented PAYMENT_SUCCESS_WEBHOOK event is normalized before durable settlement', async () => {
  let applied;
  let verifiedEventType;
  const billing = baseBilling();
  billing.applyPaymentEvent = async (input) => { applied = input; return { ok: true, outcome: 'applied' }; };
  const event = { type: 'PAYMENT_SUCCESS_WEBHOOK', data: {
    order: { order_id: 'rco_123e4567-e89b-42d3-a456-426614174000', cf_order_id: 778899, order_currency: 'INR' },
    payment: { cf_payment_id: '98765', payment_amount: 1769, payment_currency: 'INR', payment_status: 'SUCCESS' },
  } };
  const response = await handleBillingLifecycleRoute(request('/api/billing/cashfree/webhook', 'POST', event, {
    'x-webhook-signature': 'valid', 'x-webhook-timestamp': '1700000000',
  }), {
    billing,
    provider: {
      webhookReady: true, orderReady: true,
      verifyWebhook: async () => true,
      verifyPayment: async (input) => { verifiedEventType = input.eventType; return { ok: true, paid: true }; },
    },
    cryptoImpl: webcrypto,
  });
  assert.equal(response.status, 200);
  assert.equal(verifiedEventType, 'PAYMENT_SUCCESS');
  assert.equal(applied.eventType, 'PAYMENT_SUCCESS');
});

test('Cashfree documented failed and user-dropped webhook names map to durable terminal states', async () => {
  for (const [wireType, paymentStatus, normalizedType] of [
    ['PAYMENT_FAILED_WEBHOOK', 'FAILED', 'PAYMENT_FAILED'],
    ['PAYMENT_USER_DROPPED_WEBHOOK', 'USER_DROPPED', 'PAYMENT_USER_DROPPED'],
  ]) {
    let applied;
    let verifiedEventType;
    const billing = baseBilling();
    billing.applyPaymentEvent = async (input) => { applied = input; return { ok: true, outcome: 'applied' }; };
    const event = { type: wireType, data: {
      order: { order_id: 'rco_123e4567-e89b-42d3-a456-426614174000', cf_order_id: 778899, order_currency: 'INR' },
      payment: { cf_payment_id: '98765', payment_amount: 1769, payment_currency: 'INR', payment_status: paymentStatus },
    } };
    const response = await handleBillingLifecycleRoute(request('/api/billing/cashfree/webhook', 'POST', event, {
      'x-webhook-signature': 'valid', 'x-webhook-timestamp': '1700000000',
    }), {
      billing,
      provider: {
        webhookReady: true, orderReady: true,
        verifyWebhook: async () => true,
        verifyPayment: async (input) => { verifiedEventType = input.eventType; return { ok: true, terminalFailure: true }; },
      },
      cryptoImpl: webcrypto,
    });
    assert.equal(response.status, 200, wireType);
    assert.equal(verifiedEventType, normalizedType);
    assert.equal(applied.eventType, normalizedType);
  }
});

test('checkout refuses a Cashfree return URL without the required order_id placeholder before creating an intent', async () => {
  let intents = 0;
  const billing = baseBilling();
  billing.createOrderIntent = async () => { intents += 1; return {}; };
  const response = await handleBillingLifecycleRoute(request('/api/billing/subscription', 'POST', {
    action: 'start_checkout', planVersionId: '123e4567-e89b-42d3-a456-426614174000',
    billingInterval: 'monthly', customerPhone: '9876543210',
  }, { 'Idempotency-Key': 'checkout-return-1' }), {
    sessions, stores, billing,
    provider: { orderReady: true, createOrder: async () => ({}) },
    env: {
      RECRUITOS_BILLING_RETURN_URL: 'https://app.example.test/billing/return',
      RECRUITOS_BILLING_WEBHOOK_URL: 'https://api.example.test/api/billing/cashfree/webhook',
    },
  });
  assert.equal(response.status, 503);
  assert.equal(intents, 0);
});


test('Cashfree webhook verifies and hashes the exact original UTF-8 request bytes', async () => {
  const event = { type: 'PAYMENT_SUCCESS_WEBHOOK', note: 'RecruitOS ₹', data: {
    order: { order_id: 'rco_123e4567-e89b-42d3-a456-426614174000', order_currency: 'INR' },
    payment: { cf_payment_id: 'raw-byte-payment', payment_amount: 1769, payment_currency: 'INR', payment_status: 'SUCCESS' },
  } };
  const rawText = JSON.stringify(event);
  const rawBytes = new TextEncoder().encode(rawText);
  let verifiedBytes;
  let applied;
  const billing = baseBilling();
  billing.applyPaymentEvent = async (input) => { applied = input; return { ok: true, outcome: 'applied' }; };
  const response = await handleBillingLifecycleRoute(new Request('https://api.example.test/api/billing/cashfree/webhook', {
    method: 'POST',
    headers: { 'x-webhook-signature': 'valid', 'x-webhook-timestamp': '1700000000' },
    body: rawBytes,
  }), {
    billing,
    provider: {
      webhookReady: true, orderReady: true,
      verifyWebhook: async ({ rawBody }) => { verifiedBytes = rawBody; return true; },
      verifyPayment: async () => ({ ok: true, paid: true }),
    },
    cryptoImpl: webcrypto,
  });
  assert.equal(response.status, 200);
  assert.ok(verifiedBytes instanceof Uint8Array);
  assert.deepEqual(verifiedBytes, rawBytes);
  const digest = await webcrypto.subtle.digest('SHA-256', rawBytes);
  const expectedHash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
  assert.equal(applied.payloadSha256, expectedHash);
});

test('Cashfree webhook rejects invalid UTF-8 after raw-byte signature verification and before order lookup', async () => {
  let verified = 0;
  let lookups = 0;
  const billing = baseBilling();
  billing.resolveWebhookOrder = async () => { lookups += 1; return { found: false }; };
  const response = await handleBillingLifecycleRoute(new Request('https://api.example.test/api/billing/cashfree/webhook', {
    method: 'POST',
    headers: { 'x-webhook-signature': 'valid', 'x-webhook-timestamp': '1700000000' },
    body: new Uint8Array([0xff, 0xfe]),
  }), {
    billing,
    provider: {
      webhookReady: true, orderReady: true,
      verifyWebhook: async ({ rawBody }) => { verified += 1; assert.deepEqual(rawBody, new Uint8Array([0xff, 0xfe])); return true; },
      verifyPayment: async () => ({ ok: true, paid: true }),
    },
  });
  assert.equal(response.status, 400);
  assert.equal(verified, 1);
  assert.equal(lookups, 0);
});


test('subscription mutations reject invalid UTF-8 and malformed Content-Length before billing writes', async () => {
  let mutations = 0;
  const billing = baseBilling();
  billing.startTrial = async () => { mutations += 1; return { ok: true }; };
  const invalidUtf8 = await handleBillingLifecycleRoute(new Request('https://api.example.test/api/billing/subscription', {
    method: 'POST',
    headers: { cookie: 'recruitos_session=valid', origin: 'https://api.example.test', 'Content-Type': 'application/json' },
    body: new Uint8Array([0xff, 0xfe]),
  }), { sessions, stores, billing });
  assert.equal(invalidUtf8.status, 400);

  let readerCalls = 0;
  let cancelled = false;
  const malformedLength = await handleBillingLifecycleRoute({
    url: 'https://api.example.test/api/billing/subscription',
    method: 'POST',
    headers: new Headers({
      cookie: 'recruitos_session=valid',
      origin: 'https://api.example.test',
      'Content-Type': 'application/json',
      'Content-Length': '1e6',
    }),
    body: {
      getReader() { readerCalls += 1; throw new Error('must not read'); },
      cancel: async () => { cancelled = true; },
    },
  }, { sessions, stores, billing });
  assert.equal(malformedLength.status, 400);
  assert.equal(readerCalls, 0);
  assert.equal(cancelled, true);
  assert.equal(mutations, 0);
});
