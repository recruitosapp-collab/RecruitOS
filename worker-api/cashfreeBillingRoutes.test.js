import test from 'node:test';
import assert from 'node:assert/strict';
import { handleCashfreeBillingRoute } from './cashfreeBillingRoutes.js';

const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
const actorId = '123e4567-e89b-42d3-a456-426614174000';
const orderId = 'rco_123e4567-e89b-42d3-a456-426614174001';
const planVersionId = '123e4567-e89b-42d3-a456-426614174002';

function request(path, body, method = 'POST', headers = {}) {
  return new Request('https://recruitos-preview.recruitos-app.workers.dev' + path, {
    method,
    headers: {
      ...(method === 'POST' ? { Origin: 'https://recruitos-preview.recruitos-app.workers.dev', 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

function harness(overrides = {}) {
  const events = [];
  const actor = { id: actorId, name: 'Owner', email: 'owner@example.test', active: true, isOwner: true };
  const sessions = {
    async get(token) { events.push(['session', token]); return token === 'valid' ? { userId: actorId, expiresAt: 2_000_000_000_000 } : null; },
    async revoke() { events.push(['revoke']); },
  };
  const stores = { async readStore(key) { events.push(['store', key]); return key === 'users' ? [actor] : []; } };
  const repository = {
    async assertOwner(input) { events.push(['assertOwner', input]); },
    async createSubscriptionOrderIntent(input) {
      events.push(['createSubscriptionOrderIntent', input]);
      return { ok: true, duplicate: false, orderId, amountPaise: 176900, currency: 'INR', status: 'intent' };
    },
    async attachSubscriptionProviderOrder(input) { events.push(['attachSubscriptionProviderOrder', input]); return { ok: true }; },
    async createAiTopupIntent(input) {
      events.push(['createAiTopupIntent', input]);
      return { ok: true, duplicate: false, orderId, amountPaise: 9900, currency: 'INR', credits: 100, validityDays: 90, status: 'intent' };
    },
    async attachAiTopupProviderOrder(input) { events.push(['attachAiTopupProviderOrder', input]); return { ok: true }; },
    async resolveWebhookOrder(input) {
      events.push(['resolveWebhookOrder', input]);
      return overrides.resolved || { found: true, tenantId, orderId, orderKind: 'subscription', amountPaise: 176900, currency: 'INR', providerOrderId: '987654', status: 'provider_created' };
    },
    async applyPaymentEvent(input) { events.push(['applyPaymentEvent', input]); return { ok: true, duplicate: false, outcome: 'applied', orderStatus: 'paid', subscriptionStatus: 'active' }; },
    async applyAiTopupPaymentEvent(input) { events.push(['applyAiTopupPaymentEvent', input]); return { ok: true, duplicate: false, outcome: 'ai_credits_granted' }; },
  };
  const provider = {
    ready: true,
    mode: 'sandbox',
    async createOrder(input) { events.push(['providerCreateOrder', input]); return { paymentSessionId: 'session-safe', providerOrderId: '987654' }; },
    async getPaymentsForOrder(input) {
      events.push(['providerGetPaymentsForOrder', input]);
      return overrides.payments || [{
        entity: 'payment', order_id: orderId, cf_payment_id: 'payment-verify-1',
        order_amount: 1769, payment_amount: 1769,
        payment_currency: 'INR', payment_status: 'SUCCESS', is_captured: true,
      }];
    },
    async verifyWebhook() { return overrides.signatureValid !== false; },
    async sha256Hex() { return 'a'.repeat(64); },
  };
  return { events, sessions, stores, repository, provider, tenantId, now: () => 1_000_000 };
}

test('unknown durable sessions are rejected before reading tenant users or asserting owner membership', async () => {
  const h = harness();
  const response = await handleCashfreeBillingRoute(request('/api/billing/cashfree/checkout', {
    planVersionId, billingInterval: 'monthly', idempotencyKey: 'checkout-key-123', customerPhone: '9876543210',
  }, 'POST', { Cookie: 'recruitos_session=invalid' }), h);
  assert.equal(response.status, 401);
  assert.equal(h.events.some(([name]) => name === 'store'), false);
  assert.equal(h.events.some(([name]) => name === 'assertOwner'), false);
});

test('subscription checkout requires an authenticated owner and fresh database owner assertion', async () => {
  const h = harness();
  const response = await handleCashfreeBillingRoute(request('/api/billing/cashfree/checkout', {
    planVersionId, billingInterval: 'monthly', idempotencyKey: 'checkout-key-123', customerPhone: '9876543210',
  }, 'POST', { Cookie: 'recruitos_session=valid' }), h);
  const body = await response.json();
  assert.equal(response.status, 201);
  assert.equal(body.paymentSessionId, 'session-safe');
  assert.equal(body.amountPaise, 176900);
  assert.equal(body.mode, 'sandbox');
  assert.equal(h.events.some(([name]) => name === 'assertOwner'), true);
  const intent = h.events.find(([name]) => name === 'createSubscriptionOrderIntent');
  assert.deepEqual(intent[1], { actorId, planVersionId, billingInterval: 'monthly', idempotencyKey: 'checkout-key-123' });
  const provider = h.events.find(([name]) => name === 'providerCreateOrder')[1];
  assert.equal(provider.amountPaise, 176900);
  assert.equal(provider.customerId, tenantId);
});

test('a stale owner snapshot is denied when the database owner assertion reports revocation', async () => {
  const h = harness();
  h.repository.assertOwner = async () => { throw Object.assign(new Error('owner revoked'), { status: 403 }); };
  const response = await handleCashfreeBillingRoute(request('/api/billing/cashfree/checkout', {
    planVersionId, billingInterval: 'monthly', idempotencyKey: 'checkout-key-123', customerPhone: '9876543210',
  }, 'POST', { Cookie: 'recruitos_session=valid' }), h);
  assert.equal(response.status, 403);
  assert.equal(h.events.some(([name]) => name === 'createSubscriptionOrderIntent'), false);
});

test('checkout refuses client-supplied tenant and price fields', async () => {
  const h = harness();
  const response = await handleCashfreeBillingRoute(request('/api/billing/cashfree/checkout', {
    tenantId: 'attacker', amountPaise: 1, planVersionId, billingInterval: 'monthly',
    idempotencyKey: 'checkout-key-123', customerPhone: '9876543210',
  }, 'POST', { Cookie: 'recruitos_session=valid' }), h);
  assert.equal(response.status, 400);
  assert.equal(h.events.some(([name]) => name === 'createSubscriptionOrderIntent'), false);
});

test('checkout refuses missing sandbox secrets before creating an intent', async () => {
  const h = harness();
  h.provider.ready = false;
  const response = await handleCashfreeBillingRoute(request('/api/billing/cashfree/checkout', {
    planVersionId, billingInterval: 'monthly', idempotencyKey: 'checkout-key-123', customerPhone: '9876543210',
  }, 'POST', { Cookie: 'recruitos_session=valid' }), h);
  assert.equal(response.status, 503);
  assert.equal(h.events.some(([name]) => name === 'createSubscriptionOrderIntent'), false);
});

test('checkout requires a same-origin browser request', async () => {
  const h = harness();
  const req = request('/api/billing/cashfree/checkout', {
    planVersionId, billingInterval: 'monthly', idempotencyKey: 'checkout-key-123', customerPhone: '9876543210',
  }, 'POST', { Cookie: 'recruitos_session=valid', Origin: 'https://attacker.example' });
  assert.equal((await handleCashfreeBillingRoute(req, h)).status, 403);
  assert.equal(h.events.some(([name]) => name === 'createSubscriptionOrderIntent'), false);
});

test('signed webhook resolves tenant from the stored order and applies an idempotent subscription event', async () => {
  const h = harness();
  const payload = {
    type: 'PAYMENT_SUCCESS',
    data: {
      order: { order_id: orderId, cf_order_id: 987654 },
      payment: { cf_payment_id: 'payment-1', payment_status: 'SUCCESS', payment_amount: 1769, payment_currency: 'INR' },
    },
  };
  const req = new Request('https://recruitos-preview.recruitos-app.workers.dev/api/billing/cashfree/webhook', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
  });
  const response = await handleCashfreeBillingRoute(req, h);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.outcome, 'applied');
  const apply = h.events.find(([name]) => name === 'applyPaymentEvent')[1];
  assert.equal(apply.tenantId, tenantId);
  assert.equal(apply.orderId, orderId);
  assert.equal(apply.amountPaise, 176900);
  assert.equal(apply.eventType, 'PAYMENT_SUCCESS');
});

test('webhook apply tenant is derived from the resolved persisted order, not the Worker default tenant', async () => {
  const orderTenant = '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43';
  const h = harness({ resolved: {
    found: true, tenantId: orderTenant, orderId, orderKind: 'subscription',
    amountPaise: 176900, currency: 'INR', providerOrderId: '987654',
  } });
  const payload = {
    type: 'PAYMENT_SUCCESS',
    data: {
      order: { order_id: orderId, cf_order_id: 987654 },
      payment: { cf_payment_id: 'payment-cross-tenant', payment_status: 'SUCCESS', payment_amount: 1769, payment_currency: 'INR' },
    },
  };
  const req = new Request('https://recruitos-preview.recruitos-app.workers.dev/api/billing/cashfree/webhook', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
  });
  assert.equal((await handleCashfreeBillingRoute(req, h)).status, 200);
  const apply = h.events.find(([name]) => name === 'applyPaymentEvent')[1];
  assert.equal(apply.tenantId, orderTenant);
  assert.notEqual(apply.tenantId, tenantId);
});

test('webhook signature failure never resolves or applies an order', async () => {
  const h = harness({ signatureValid: false });
  const req = new Request('https://recruitos-preview.recruitos-app.workers.dev/api/billing/cashfree/webhook', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
  });
  assert.equal((await handleCashfreeBillingRoute(req, h)).status, 401);
  assert.equal(h.events.some(([name]) => name === 'resolveWebhookOrder'), false);
});

test('signed AI top-up webhook applies the purchased-credit grant RPC only after stored intent match', async () => {
  const h = harness({ resolved: { found: true, tenantId, orderId, orderKind: 'ai_credit_topup', amountPaise: 9900, currency: 'INR', providerOrderId: '987654' } });
  const payload = {
    type: 'PAYMENT_SUCCESS',
    data: {
      order: { order_id: orderId, cf_order_id: 987654 },
      payment: { cf_payment_id: 'payment-2', payment_status: 'SUCCESS', payment_amount: 99, payment_currency: 'INR' },
    },
  };
  const req = new Request('https://recruitos-preview.recruitos-app.workers.dev/api/billing/cashfree/webhook', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
  });
  const response = await handleCashfreeBillingRoute(req, h);
  assert.equal(response.status, 200);
  assert.equal(h.events.some(([name]) => name === 'applyAiTopupPaymentEvent'), true);
});

test('webhook rejects amount and provider-order mismatches before the apply RPC', async () => {
  const h = harness();
  const payload = {
    type: 'PAYMENT_SUCCESS',
    data: {
      order: { order_id: orderId, cf_order_id: 123 },
      payment: { cf_payment_id: 'payment-3', payment_status: 'SUCCESS', payment_amount: 1, payment_currency: 'INR' },
    },
  };
  const req = new Request('https://recruitos-preview.recruitos-app.workers.dev/api/billing/cashfree/webhook', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
  });
  const response = await handleCashfreeBillingRoute(req, h);
  assert.equal(response.status, 409);
  assert.equal(h.events.some(([name]) => name === 'applyPaymentEvent'), false);
});

test('webhook rejects an event name that contradicts the signed payment status before resolving an order', async () => {
  const h = harness();
  const payload = {
    type: 'PAYMENT_FAILED',
    data: {
      order: { order_id: orderId },
      payment: { cf_payment_id: 'payment-mismatch', payment_status: 'SUCCESS', payment_amount: 1769, payment_currency: 'INR' },
    },
  };
  const req = new Request('https://recruitos-preview.recruitos-app.workers.dev/api/billing/cashfree/webhook', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
  });
  const response = await handleCashfreeBillingRoute(req, h);
  assert.equal(response.status, 400);
  assert.equal(h.events.some(([name]) => name === 'resolveWebhookOrder'), false);
  assert.equal(h.events.some(([name]) => name === 'applyPaymentEvent'), false);
});

test('webhook rejects an unsupported event name instead of falling back to a successful payment status', async () => {
  const h = harness();
  const payload = {
    type: 'REFUND_SUCCESS',
    data: {
      order: { order_id: orderId },
      payment: { cf_payment_id: 'payment-unsupported', payment_status: 'SUCCESS', payment_amount: 1769, payment_currency: 'INR' },
    },
  };
  const req = new Request('https://recruitos-preview.recruitos-app.workers.dev/api/billing/cashfree/webhook', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
  });
  const response = await handleCashfreeBillingRoute(req, h);
  assert.equal(response.status, 400);
  assert.equal(h.events.some(([name]) => name === 'resolveWebhookOrder'), false);
});

test('checkout rejects an oversized declared body before creating a billing intent', async () => {
  const h = harness();
  const req = request('/api/billing/cashfree/checkout', {
    planVersionId, billingInterval: 'monthly', idempotencyKey: 'checkout-key-123', customerPhone: '9876543210',
  }, 'POST', { Cookie: 'recruitos_session=valid', 'Content-Length': '16001' });
  const response = await handleCashfreeBillingRoute(req, h);
  assert.equal(response.status, 413);
  assert.equal(h.events.some(([name]) => name === 'createSubscriptionOrderIntent'), false);
});

test('webhook enforces its byte ceiling while reading a chunked body', async () => {
  const h = harness();
  let cancelled = false;
  const stream = new ReadableStream({
    pull(controller) {
      controller.enqueue(new Uint8Array(64 * 1024));
      if (cancelled) controller.close();
    },
    cancel() { cancelled = true; },
  });
  const req = new Request('https://recruitos-preview.recruitos-app.workers.dev/api/billing/cashfree/webhook', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: stream, duplex: 'half',
  });
  const response = await handleCashfreeBillingRoute(req, h);
  assert.equal(response.status, 413);
  assert.equal(h.events.some(([name]) => name === 'resolveWebhookOrder'), false);
});

test('webhook rejects a malformed non-string event type even when payment status is successful', async () => {
  const h = harness();
  const payload = {
    type: 123,
    data: {
      order: { order_id: orderId },
      payment: { cf_payment_id: 'payment-malformed-type', payment_status: 'SUCCESS', payment_amount: 1769, payment_currency: 'INR' },
    },
  };
  const req = new Request('https://recruitos-preview.recruitos-app.workers.dev/api/billing/cashfree/webhook', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
  });
  const response = await handleCashfreeBillingRoute(req, h);
  assert.equal(response.status, 400);
  assert.equal(h.events.some(([name]) => name === 'resolveWebhookOrder'), false);
});

function webhookRequestFor(payload) {
  return new Request('https://recruitos-preview.recruitos-app.workers.dev/api/billing/cashfree/webhook', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

function validSubscriptionWebhook(paymentId = 'payment-failure-path') {
  return {
    type: 'PAYMENT_SUCCESS',
    data: {
      order: { order_id: orderId, cf_order_id: 987654 },
      payment: { cf_payment_id: paymentId, payment_status: 'SUCCESS', payment_amount: 1769, payment_currency: 'INR' },
    },
  };
}

test('webhook returns 503 and never resolves an order when signature verification throws', async () => {
  const h = harness();
  h.provider.verifyWebhook = async () => { throw new Error('WebCrypto unavailable'); };
  const response = await handleCashfreeBillingRoute(webhookRequestFor({}), h);
  const body = await response.json();
  assert.equal(response.status, 503);
  assert.equal(body.code, 'CASHFREE_SIGNATURE_VERIFICATION_UNAVAILABLE');
  assert.equal(h.events.some(([name]) => name === 'resolveWebhookOrder'), false);
});

test('webhook rejects a truthy non-boolean signature verifier result', async () => {
  const h = harness();
  h.provider.verifyWebhook = async () => 'verified';
  const response = await handleCashfreeBillingRoute(webhookRequestFor({}), h);
  assert.equal(response.status, 401);
  assert.equal(h.events.some(([name]) => name === 'resolveWebhookOrder'), false);
});

test('webhook returns 503 without applying an event when payload fingerprinting throws', async () => {
  const h = harness();
  h.provider.sha256Hex = async () => { throw new Error('digest unavailable'); };
  const response = await handleCashfreeBillingRoute(webhookRequestFor(validSubscriptionWebhook()), h);
  const body = await response.json();
  assert.equal(response.status, 503);
  assert.equal(body.code, 'CASHFREE_WEBHOOK_FINGERPRINT_UNAVAILABLE');
  assert.equal(h.events.some(([name]) => name === 'resolveWebhookOrder'), true);
  assert.equal(h.events.some(([name]) => name === 'applyPaymentEvent'), false);
});

test('webhook rejects an invalid fingerprint before calling the idempotent apply RPC', async () => {
  const h = harness();
  h.provider.sha256Hex = async () => 'not-a-sha256';
  const response = await handleCashfreeBillingRoute(webhookRequestFor(validSubscriptionWebhook()), h);
  const body = await response.json();
  assert.equal(response.status, 503);
  assert.equal(body.code, 'CASHFREE_WEBHOOK_FINGERPRINT_INVALID');
  assert.equal(h.events.some(([name]) => name === 'applyPaymentEvent'), false);
});

test('webhook returns 503 rather than acknowledging a failed idempotent database apply', async () => {
  const h = harness();
  h.repository.applyPaymentEvent = async () => { throw new Error('idempotency conflict'); };
  const response = await handleCashfreeBillingRoute(webhookRequestFor(validSubscriptionWebhook()), h);
  assert.equal(response.status, 503);
  assert.equal(h.events.some(([name]) => name === 'resolveWebhookOrder'), true);
});

test('unknown signed webhook orders are acknowledged as ignored without applying a payment', async () => {
  const h = harness();
  h.repository.resolveWebhookOrder = async () => ({ found: false });
  const response = await handleCashfreeBillingRoute(webhookRequestFor(validSubscriptionWebhook()), h);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.ignored, true);
  assert.equal(h.events.some(([name]) => name === 'applyPaymentEvent'), false);
});


test('verification requires a valid owner session before resolving the order or contacting Cashfree', async () => {
  const h = harness();
  const response = await handleCashfreeBillingRoute(request('/api/billing/cashfree/verify', { orderId }, 'POST', {
    Cookie: 'recruitos_session=invalid',
  }), h);
  assert.equal(response.status, 401);
  assert.equal(h.events.some(([name]) => name === 'resolveWebhookOrder'), false);
  assert.equal(h.events.some(([name]) => name === 'providerGetPaymentsForOrder'), false);
});

test('verification rejects an order belonging to another tenant before Cashfree lookup', async () => {
  const h = harness({ resolved: {
    found: true, tenantId: '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
    orderId, orderKind: 'subscription', amountPaise: 176900, currency: 'INR', status: 'provider_created',
  } });
  const response = await handleCashfreeBillingRoute(request('/api/billing/cashfree/verify', { orderId }, 'POST', {
    Cookie: 'recruitos_session=valid',
  }), h);
  assert.equal(response.status, 404);
  assert.equal(h.events.some(([name]) => name === 'providerGetPaymentsForOrder'), false);
  assert.equal(h.events.some(([name]) => name === 'applyPaymentEvent'), false);
});

test('verification applies only a captured SUCCESS payment matching the stored INR intent', async () => {
  const h = harness();
  const response = await handleCashfreeBillingRoute(request('/api/billing/cashfree/verify', { orderId }, 'POST', {
    Cookie: 'recruitos_session=valid',
  }), h);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.paid, true);
  assert.equal(body.paymentStatus, 'SUCCESS');
  const applied = h.events.find(([name]) => name === 'applyPaymentEvent')[1];
  assert.equal(applied.tenantId, tenantId);
  assert.equal(applied.orderId, orderId);
  assert.equal(applied.eventType, 'PAYMENT_SUCCESS');
  assert.equal(applied.paymentId, 'payment-verify-1');
  assert.equal(applied.amountPaise, 176900);
  assert.match(applied.providerEventKey, /^cashfree-verify:/);
});

test('verification returns pending for failed or pending attempts without mutating subscription state', async () => {
  const h = harness({ payments: [{
    entity: 'payment', order_id: orderId, cf_payment_id: 'payment-pending',
    order_amount: 1769, order_currency: 'INR', payment_amount: 1769,
    payment_currency: 'INR', payment_status: 'PENDING', is_captured: false,
  }] });
  const response = await handleCashfreeBillingRoute(request('/api/billing/cashfree/verify', { orderId }, 'POST', {
    Cookie: 'recruitos_session=valid',
  }), h);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.paid, false);
  assert.equal(body.paymentStatus, 'PENDING');
  assert.equal(h.events.some(([name]) => name === 'applyPaymentEvent'), false);
});

test('verification rejects amount mismatch and multiple successful payments before the apply RPC', async () => {
  const mismatched = harness({ payments: [{
    entity: 'payment', order_id: orderId, cf_payment_id: 'payment-wrong-amount',
    order_amount: 1, order_currency: 'INR', payment_amount: 1,
    payment_currency: 'INR', payment_status: 'SUCCESS', is_captured: true,
  }] });
  const mismatchResponse = await handleCashfreeBillingRoute(request('/api/billing/cashfree/verify', { orderId }, 'POST', {
    Cookie: 'recruitos_session=valid',
  }), mismatched);
  assert.equal(mismatchResponse.status, 409);
  assert.equal(mismatched.events.some(([name]) => name === 'applyPaymentEvent'), false);

  const duplicateSuccess = harness({ payments: [
    { entity: 'payment', order_id: orderId, cf_payment_id: 'payment-a', order_amount: 1769, order_currency: 'INR', payment_amount: 1769, payment_currency: 'INR', payment_status: 'SUCCESS', is_captured: true },
    { entity: 'payment', order_id: orderId, cf_payment_id: 'payment-b', order_amount: 1769, order_currency: 'INR', payment_amount: 1769, payment_currency: 'INR', payment_status: 'SUCCESS', is_captured: true },
  ] });
  const duplicateResponse = await handleCashfreeBillingRoute(request('/api/billing/cashfree/verify', { orderId }, 'POST', {
    Cookie: 'recruitos_session=valid',
  }), duplicateSuccess);
  assert.equal(duplicateResponse.status, 409);
  assert.equal(duplicateSuccess.events.some(([name]) => name === 'applyPaymentEvent'), false);
});

test('verification refuses client-supplied amounts and cross-tenant overrides', async () => {
  const h = harness();
  const response = await handleCashfreeBillingRoute(request('/api/billing/cashfree/verify', {
    orderId, amountPaise: 1, tenantId,
  }, 'POST', { Cookie: 'recruitos_session=valid' }), h);
  assert.equal(response.status, 400);
  assert.equal(h.events.some(([name]) => name === 'resolveWebhookOrder'), false);
});

test('verification treats an already-paid persisted order as idempotently complete', async () => {
  const h = harness({ resolved: {
    found: true, tenantId, orderId, orderKind: 'subscription',
    amountPaise: 176900, currency: 'INR', providerOrderId: '987654', status: 'paid',
  } });
  const response = await handleCashfreeBillingRoute(request('/api/billing/cashfree/verify', { orderId }, 'POST', {
    Cookie: 'recruitos_session=valid',
  }), h);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.paid, true);
  assert.equal(body.alreadyPaid, true);
  assert.equal(h.events.some(([name]) => name === 'providerGetPaymentsForOrder'), false);
});

test('verification fails closed when Cashfree lookup or database reconciliation is unavailable', async () => {
  const providerFailure = harness();
  providerFailure.provider.getPaymentsForOrder = async () => { throw new Error('sandbox unavailable'); };
  const providerResponse = await handleCashfreeBillingRoute(request('/api/billing/cashfree/verify', { orderId }, 'POST', {
    Cookie: 'recruitos_session=valid',
  }), providerFailure);
  assert.equal(providerResponse.status, 502);
  assert.equal(providerFailure.events.some(([name]) => name === 'applyPaymentEvent'), false);

  const persistenceFailure = harness();
  persistenceFailure.repository.applyPaymentEvent = async () => { throw new Error('RPC unavailable'); };
  const persistenceResponse = await handleCashfreeBillingRoute(request('/api/billing/cashfree/verify', { orderId }, 'POST', {
    Cookie: 'recruitos_session=valid',
  }), persistenceFailure);
  assert.equal(persistenceResponse.status, 503);
});


test('persisted paid status remains readable when Cashfree sandbox credentials are unavailable', async () => {
  const h = harness({ resolved: {
    found: true, tenantId, orderId, orderKind: 'subscription',
    amountPaise: 176900, currency: 'INR', providerOrderId: '987654', status: 'paid',
  } });
  h.provider.ready = false;
  const response = await handleCashfreeBillingRoute(request('/api/billing/cashfree/verify', { orderId }, 'POST', {
    Cookie: 'recruitos_session=valid',
  }), h);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.paid, true);
  assert.equal(body.alreadyPaid, true);
  assert.equal(h.events.some(([name]) => name === 'providerGetPaymentsForOrder'), false);
});


test('verification accepts Cashfree payment responses that omit order_currency but rejects an explicit non-INR value', async () => {
  const omitted = harness({ payments: [{
    entity: 'payment', order_id: orderId, cf_payment_id: 'payment-no-order-currency',
    order_amount: 1769, payment_amount: 1769, payment_currency: 'INR',
    payment_status: 'SUCCESS', is_captured: true,
  }] });
  const omittedResponse = await handleCashfreeBillingRoute(request('/api/billing/cashfree/verify', { orderId }, 'POST', {
    Cookie: 'recruitos_session=valid',
  }), omitted);
  assert.equal(omittedResponse.status, 200);
  assert.equal((await omittedResponse.json()).paid, true);

  const wrongCurrency = harness({ payments: [{
    entity: 'payment', order_id: orderId, cf_payment_id: 'payment-wrong-currency',
    order_amount: 1769, order_currency: 'USD', payment_amount: 1769,
    payment_currency: 'INR', payment_status: 'SUCCESS', is_captured: true,
  }] });
  const wrongCurrencyResponse = await handleCashfreeBillingRoute(request('/api/billing/cashfree/verify', { orderId }, 'POST', {
    Cookie: 'recruitos_session=valid',
  }), wrongCurrency);
  assert.equal(wrongCurrencyResponse.status, 409);
  assert.equal(wrongCurrency.events.some(([name]) => name === 'applyPaymentEvent'), false);
});
