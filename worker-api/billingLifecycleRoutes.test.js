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

test('subscription mutation requires an owner session', async () => {
  const noSession = await handleBillingLifecycleRoute(new Request('https://api.example.test/api/billing/subscription', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'trial-0001' }, body: JSON.stringify({ action: 'start_trial', planVersionId: '123e4567-e89b-42d3-a456-426614174000' }) }), { sessions, stores, billing: baseBilling() });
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

test('checkout fails closed before creating an order intent when sandbox provider is unavailable', async () => {
  let intentCalls = 0;
  const billing = baseBilling();
  billing.createOrderIntent = async () => { intentCalls += 1; return {}; };
  const response = await handleBillingLifecycleRoute(request('/api/billing/subscription', 'POST', {
    action: 'checkout', planVersionId: '123e4567-e89b-42d3-a456-426614174000',
    billingInterval: 'monthly', customerPhone: '9876543210',
  }, { 'Idempotency-Key': 'checkout-001' }), {
    sessions, stores, billing, provider: { orderReady: false },
    env: { RECRUITOS_BILLING_RETURN_URL: 'https://app.example.test/return?order_id={order_id}', RECRUITOS_BILLING_WEBHOOK_URL: 'https://api.example.test/api/billing/cashfree/webhook' },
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
    env: { RECRUITOS_BILLING_RETURN_URL: 'https://app.example.test/return?order_id={order_id}', RECRUITOS_BILLING_WEBHOOK_URL: 'https://api.example.test/api/billing/cashfree/webhook' },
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
    method: 'POST', headers: { cookie: 'recruitos_session=valid', 'Content-Type': 'application/json' },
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
    action: 'checkout', planVersionId: '123e4567-e89b-42d3-a456-426614174000',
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
