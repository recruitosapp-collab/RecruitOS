import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeCashfreeRefundWebhook } from './cashfreeRefundWebhook.js';
import { handleCashfreeBillingRoute } from './cashfreeBillingRoutes.js';

const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
const orderId = 'rco_123e4567-e89b-42d3-a456-426614174001';

function refundEvent(overrides = {}) {
  return {
    type: 'REFUND_STATUS_WEBHOOK',
    event_time: '2026-12-01T10:15:30+05:30',
    data: {
      refund: {
        cf_refund_id: 1553338,
        cf_payment_id: 918812,
        refund_id: 'refund_00912',
        order_id: orderId,
        entity: 'Refund',
        refund_amount: 100.81,
        refund_currency: 'INR',
        refund_status: 'SUCCESS',
        refund_type: 'MERCHANT_INITIATED',
        ...overrides,
      },
    },
  };
}

function autoRefundEvent() {
  return {
    type: 'AUTO_REFUND_STATUS_WEBHOOK',
    event_time: '2026-12-01T10:15:30+05:30',
    data: {
      auto_refund: {
        event: 'AUTO-REFUND',
        cf_refund_id: 1553338,
        cf_payment_id: 918812,
        order_id: orderId,
        refund_amount: 100.81,
        refund_currency: 'INR',
        refund_status: 'SUCCESS',
        refund_type: 'PAYMENT_AUTO_REFUND',
      },
    },
  };
}

function webhookRequest(event) {
  return new Request('https://recruitos-preview.recruitos-app.workers.dev/api/billing/cashfree/webhook', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(event),
  });
}

function routeHarness(overrides = {}) {
  const calls = [];
  return {
    calls,
    repository: {
      async reconcileCashfreeRefundWebhook(input) {
        calls.push(input);
        return overrides.result || { found: true, duplicate: false, outcome: 'applied_success' };
      },
    },
    provider: {
      ready: overrides.ready !== false,
      mode: overrides.mode || 'sandbox',
      async verifyWebhook() { return overrides.signatureValid !== false; },
      async sha256Hex() { return 'a'.repeat(64); },
    },
  };
}

test('normalizes the documented merchant refund envelope to exact integer paise', () => {
  const result = normalizeCashfreeRefundWebhook(refundEvent());
  assert.deepEqual(result, {
    kind: 'refund',
    eventKind: 'refund_status',
    orderId,
    cfPaymentId: '918812',
    merchantRefundId: 'refund_00912',
    providerRefundId: '1553338',
    amountPaise: 10081,
    currency: 'INR',
    status: 'SUCCESS',
    eventTime: '2026-12-01T04:45:30.000Z',
  });
});

test('accepts only Cashfree documented refund statuses', () => {
  for (const status of ['PENDING', 'PENDING_APPROVAL', 'CANCELLED', 'ONHOLD', 'REJECTED', 'SUCCESS']) {
    assert.equal(normalizeCashfreeRefundWebhook(refundEvent({ refund_status: status })).kind, 'refund');
  }
  assert.equal(normalizeCashfreeRefundWebhook(refundEvent({ refund_status: 'FAILED' })).kind, 'invalid');
});

test('rejects non-INR, sub-paise and malformed refund identities', () => {
  assert.equal(normalizeCashfreeRefundWebhook(refundEvent({ refund_currency: 'USD' })).kind, 'invalid');
  assert.equal(normalizeCashfreeRefundWebhook(refundEvent({ refund_amount: 1.001 })).kind, 'invalid');
  assert.equal(normalizeCashfreeRefundWebhook(refundEvent({ refund_id: 'x' })).kind, 'invalid');
  assert.equal(normalizeCashfreeRefundWebhook(refundEvent({ cf_payment_id: 'payment-x' })).kind, 'invalid');
  assert.equal(normalizeCashfreeRefundWebhook(refundEvent({ entity: 'payment' })).kind, 'invalid');
});

test('ignores non-merchant refund types without changing invoice refund state', () => {
  assert.deepEqual(
    normalizeCashfreeRefundWebhook(refundEvent({ refund_type: 'PAYMENT_AUTO_REFUND' })),
    { kind: 'ignored', reason: 'unsupported_refund_type' },
  );
});

test('validates and acknowledges the separate Cashfree auto-refund envelope without applying it', () => {
  assert.deepEqual(
    normalizeCashfreeRefundWebhook(autoRefundEvent()),
    { kind: 'ignored', reason: 'auto_refund_not_invoice_refund' },
  );
  assert.equal(normalizeCashfreeRefundWebhook({ ...autoRefundEvent(), data: {} }).kind, 'invalid');
  const malformed = autoRefundEvent();
  malformed.data.auto_refund.event = 'OTHER';
  assert.equal(normalizeCashfreeRefundWebhook(malformed).kind, 'invalid');
});

test('does not classify payment events as refund events', () => {
  assert.deepEqual(normalizeCashfreeRefundWebhook({ type: 'PAYMENT_SUCCESS' }), { kind: 'not_refund' });
});

test('invalid refund timestamps are rejected', () => {
  assert.equal(normalizeCashfreeRefundWebhook({ ...refundEvent(), event_time: '2026-12-01' }).kind, 'invalid');
});

test('signed merchant refund webhook calls only the tenant-resolving reconciliation RPC adapter', async () => {
  const h = routeHarness();
  const response = await handleCashfreeBillingRoute(webhookRequest(refundEvent()), {
    repository: h.repository,
    provider: h.provider,
  });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.outcome, 'applied_success');
  assert.equal(h.calls.length, 1);
  assert.equal(h.calls[0].orderId, orderId);
  assert.equal(h.calls[0].cfPaymentId, '918812');
  assert.equal(h.calls[0].merchantRefundId, 'refund_00912');
  assert.equal(h.calls[0].providerRefundId, '1553338');
  assert.equal(h.calls[0].amountPaise, 10081);
  assert.equal(h.calls[0].payloadSha256, 'a'.repeat(64));
  assert.equal(Object.hasOwn(h.calls[0], 'tenantId'), false);
  assert.equal(Object.hasOwn(h.calls[0], 'actorId'), false);
});

test('signature failure never invokes refund reconciliation', async () => {
  const h = routeHarness({ signatureValid: false });
  const response = await handleCashfreeBillingRoute(webhookRequest(refundEvent()), {
    repository: h.repository,
    provider: h.provider,
  });
  assert.equal(response.status, 401);
  assert.equal(h.calls.length, 0);
});

test('an unmatched refund is acknowledged without disclosing another tenant', async () => {
  const h = routeHarness({ result: { found: false, ignored: true } });
  const response = await handleCashfreeBillingRoute(webhookRequest(refundEvent()), {
    repository: h.repository,
    provider: h.provider,
  });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.ignored, true);
  assert.equal(Object.hasOwn(body, 'tenantId'), false);
});

test('contradictory terminal provider outcome is returned as a conflict', async () => {
  const h = routeHarness({ result: { found: true, duplicate: false, outcome: 'conflict' } });
  const response = await handleCashfreeBillingRoute(webhookRequest(refundEvent({ refund_status: 'CANCELLED' })), {
    repository: h.repository,
    provider: h.provider,
  });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.outcome, 'conflict');
  assert.equal(body.attentionRequired, true);
  assert.equal(h.calls.length, 1);
});

test('auto-refund webhook is acknowledged without touching the manual invoice refund ledger', async () => {
  const h = routeHarness();
  const response = await handleCashfreeBillingRoute(webhookRequest(autoRefundEvent()), {
    repository: h.repository,
    provider: h.provider,
  });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.ignored, true);
  assert.equal(h.calls.length, 0);
});

test('refund reconciliation fails closed when the repository adapter is absent', async () => {
  const h = routeHarness();
  const response = await handleCashfreeBillingRoute(webhookRequest(refundEvent()), {
    repository: {},
    provider: h.provider,
  });
  assert.equal(response.status, 503);
});


test('preserves the exact raw body through signature verification and payload hashing', async () => {
  const h = routeHarness();
  const rawBody = '  ' + JSON.stringify(refundEvent()) + '\n';
  const steps = [];
  let verifiedBody = '';
  let hashedBody = '';
  h.provider.verifyWebhook = async (_headers, body) => {
    steps.push('verify');
    verifiedBody = body;
    return true;
  };
  h.provider.sha256Hex = async (body) => {
    steps.push('hash');
    hashedBody = body;
    return 'b'.repeat(64);
  };
  h.repository.reconcileCashfreeRefundWebhook = async (input) => {
    steps.push('repository');
    h.calls.push(input);
    return { found: true, duplicate: false, outcome: 'applied_success' };
  };
  const request = new Request('https://recruitos-preview.recruitos-app.workers.dev/api/billing/cashfree/webhook', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: rawBody,
  });
  const response = await handleCashfreeBillingRoute(request, { repository: h.repository, provider: h.provider });
  assert.equal(response.status, 200);
  assert.equal(verifiedBody, rawBody);
  assert.equal(hashedBody, rawBody);
  assert.deepEqual(steps, ['verify', 'hash', 'repository']);
  assert.equal(h.calls[0].payloadSha256, 'b'.repeat(64));
});

test('signature verifier exceptions fail closed before refund reconciliation', async () => {
  const h = routeHarness();
  h.provider.verifyWebhook = async () => { throw new Error('verification unavailable'); };
  const response = await handleCashfreeBillingRoute(webhookRequest(refundEvent()), {
    repository: h.repository,
    provider: h.provider,
  });
  assert.equal(response.status, 503);
  assert.equal(h.calls.length, 0);
});

test('payload digest exceptions and malformed digests fail closed before refund reconciliation', async () => {
  for (const digest of [null, 'not-a-sha256-digest', 'A'.repeat(64)]) {
    const h = routeHarness();
    h.provider.sha256Hex = async () => digest;
    const response = await handleCashfreeBillingRoute(webhookRequest(refundEvent()), {
      repository: h.repository,
      provider: h.provider,
    });
    assert.equal(response.status, 503);
    assert.equal(h.calls.length, 0);
  }
  const h = routeHarness();
  h.provider.sha256Hex = async () => { throw new Error('digest unavailable'); };
  const response = await handleCashfreeBillingRoute(webhookRequest(refundEvent()), {
    repository: h.repository,
    provider: h.provider,
  });
  assert.equal(response.status, 503);
  assert.equal(h.calls.length, 0);
});

test('replayed identical refund webhook payload is surfaced as a duplicate', async () => {
  const h = routeHarness();
  const outcomes = [
    { found: true, duplicate: false, outcome: 'applied_success' },
    { found: true, duplicate: true, outcome: 'duplicate' },
  ];
  h.repository.reconcileCashfreeRefundWebhook = async (input) => {
    h.calls.push(input);
    return outcomes.shift();
  };
  const first = await handleCashfreeBillingRoute(webhookRequest(refundEvent()), {
    repository: h.repository,
    provider: h.provider,
  });
  const second = await handleCashfreeBillingRoute(webhookRequest(refundEvent()), {
    repository: h.repository,
    provider: h.provider,
  });
  const firstBody = await first.json();
  const secondBody = await second.json();
  assert.equal(first.status, 200);
  assert.equal(firstBody.outcome, 'applied_success');
  assert.equal(second.status, 200);
  assert.equal(secondBody.duplicate, true);
  assert.equal(secondBody.outcome, 'duplicate');
  assert.equal(h.calls.length, 2);
  assert.equal(h.calls[0].payloadSha256, h.calls[1].payloadSha256);
});


test('payment and AI top-up digest failures fail closed before payment application', async () => {
  const cases = [
    { orderKind: 'ai_credit_topup', amountPaise: 10081, paymentAmount: 100.81, applyMethod: 'applyAiTopupPaymentEvent' },
    {
      orderKind: 'subscription',
      amountPaise: 11800,
      paymentAmount: 118,
      subtotalPaise: 10000,
      gstAmountPaise: 1800,
      gstRateBasisPoints: 1800,
      applyMethod: 'applyPaymentEvent',
    },
  ];

  for (const item of cases) {
    for (const digestMode of ['throw', 'malformed']) {
      const h = routeHarness();
      let resolveCalls = 0;
      let applyCalls = 0;
      h.repository.resolveWebhookOrder = async ({ orderId: requestedOrderId }) => {
        resolveCalls += 1;
        assert.equal(requestedOrderId, orderId);
        return {
          found: true,
          orderKind: item.orderKind,
          tenantId,
          providerOrderId: 'cf_order_123',
          amountPaise: item.amountPaise,
          currency: 'INR',
          ...(item.orderKind === 'subscription' ? {
            subtotalPaise: item.subtotalPaise,
            gstAmountPaise: item.gstAmountPaise,
            gstRateBasisPoints: item.gstRateBasisPoints,
          } : {}),
        };
      };
      h.repository[item.applyMethod] = async () => {
        applyCalls += 1;
        return { ok: true, outcome: 'applied' };
      };
      h.provider.sha256Hex = async () => {
        if (digestMode === 'throw') throw new Error('digest unavailable');
        return 'A'.repeat(64);
      };

      const event = {
        type: 'PAYMENT_SUCCESS',
        data: {
          order: { order_id: orderId, cf_order_id: 'cf_order_123' },
          payment: {
            cf_payment_id: '918812',
            payment_amount: item.paymentAmount,
            payment_currency: 'INR',
            payment_status: 'SUCCESS',
          },
        },
      };
      const response = await handleCashfreeBillingRoute(webhookRequest(event), {
        repository: h.repository,
        provider: h.provider,
      });

      assert.equal(response.status, 503);
      assert.equal(resolveCalls, 1);
      assert.equal(applyCalls, 0);
    }
  }
});
