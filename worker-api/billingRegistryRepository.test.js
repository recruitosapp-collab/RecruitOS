import test from 'node:test';
import assert from 'node:assert/strict';

import { createBillingRegistryRepository } from './billingRegistryRepository.js';

const tenantId = '11111111-1111-4111-8111-111111111111';
const actorId = '22222222-2222-4222-8222-222222222222';
const invoiceId = '33333333-3333-4333-8333-333333333333';
const refundId = '44444444-4444-4444-8444-444444444444';
const paymentReference = 'cf-payment-2026-001';

function invoiceInput() {
  return {
    invoiceId,
    registeredBy: actorId,
    invoiceNumber: 'INV-2026-001',
    planCode: 'agency',
    planVersion: 1,
    billingPeriodStart: '2026-12-01',
    billingPeriodEnd: '2026-12-31',
    currency: 'INR',
    subtotalPaise: 10000,
    gstAmountPaise: 1800,
    totalAmountPaise: 11800,
    issuedAt: '2026-12-01T10:00:00.000Z',
    dueAt: '2026-12-15T10:00:00.000Z',
    invoiceSnapshot: {
      billTo: { legalName: 'Example Customer' },
      lineItems: [{ description: 'RecruitOS Agency plan', subtotalPaise: 10000, gstAmountPaise: 1800, totalPaise: 11800 }],
    },
  };
}

function repository(fetchImpl) {
  return createBillingRegistryRepository({
    supabaseUrl: 'https://recruitos-test.supabase.co',
    serviceRoleKey: 'test-only-service-role-key',
    tenantId,
    fetchImpl,
  });
}

test('invoice registration pins tenant and actor and stores integer paise', async () => {
  let captured;
  const repo = repository(async (url, init) => {
    captured = { url, init, body: JSON.parse(init.body) };
    return Response.json({ invoice_id: invoiceId, duplicate: false });
  });
  const result = await repo.registerInvoiceSnapshot(invoiceInput());
  assert.equal(result.invoice_id, invoiceId);
  assert.equal(captured.url.pathname, '/rest/v1/rpc/recruitos_register_billing_invoice');
  assert.equal(captured.body.p_tenant_id, tenantId);
  assert.equal(captured.body.p_registered_by, actorId);
  assert.equal(captured.body.p_total_amount_paise, 11800);
  assert.equal(captured.body.p_currency, 'INR');
  assert.equal(captured.init.method, 'POST');
});

test('invoice registration rejects unreconciled line items before persistence', async () => {
  let called = false;
  const repo = repository(async () => { called = true; return Response.json({}); });
  const input = invoiceInput();
  input.invoiceSnapshot.lineItems[0].gstAmountPaise = 1700;
  await assert.rejects(() => repo.registerInvoiceSnapshot(input), /line item 1 does not reconcile|line items do not reconcile/);
  assert.equal(called, false);
});

test('verified payment registration binds the invoice and authenticated verifier', async () => {
  let captured;
  const repo = repository(async (url, init) => {
    captured = { url, body: JSON.parse(init.body) };
    return Response.json({ payment_reference: paymentReference, duplicate: false });
  });
  await repo.registerVerifiedPayment({
    invoiceId, verifiedBy: actorId, paymentReference,
    providerCode: 'cashfree', providerOrderReference: 'cf-order-2026-001',
    currency: 'INR', paidAmountPaise: 11800, gstAmountPaise: 1800,
    paidAt: '2026-12-01T10:05:00.000Z', verificationReference: 'sandbox-order-status:cf-order-2026-001',
  });
  assert.equal(captured.url.pathname, '/rest/v1/rpc/recruitos_register_billing_payment');
  assert.equal(captured.body.p_tenant_id, tenantId);
  assert.equal(captured.body.p_verified_by, actorId);
  assert.equal(captured.body.p_invoice_id, invoiceId);
  assert.equal(captured.body.p_paid_amount_paise, 11800);
});

test('refund account registration binds a verified invoice payment and Owner actor', async () => {
  let captured;
  const repo = repository(async (url, init) => {
    captured = { url, body: JSON.parse(init.body) };
    return Response.json({ invoice_id: invoiceId, duplicate: false });
  });
  await repo.registerRefundAccount({
    invoiceId, paymentReference, registeredBy: actorId,
    currency: 'INR', paidAmountPaise: 11800, gstAmountPaise: 1800,
  });
  assert.equal(captured.url.pathname, '/rest/v1/rpc/recruitos_register_billing_refund_account');
  assert.equal(captured.body.p_tenant_id, tenantId);
  assert.equal(captured.body.p_registered_by, actorId);
  assert.equal(captured.body.p_payment_reference, paymentReference);
});

test('refund events require deterministic idempotency keys and pin the actor and tenant', async () => {
  let captured;
  const repo = repository(async (url, init) => {
    captured = { url, body: JSON.parse(init.body) };
    return Response.json({ event_id: '55555555-5555-4555-8555-555555555555', duplicate: false });
  });
  await repo.appendRefundEvent({
    invoiceId, paymentReference,
    event: {
      type: 'refund_requested', refundId, actorId, amountPaise: 5000, currency: 'INR',
      idempotencyKey: 'billing-refund:' + refundId + ':requested',
      reason: 'Customer requested a partial refund',
    },
  });
  assert.equal(captured.url.pathname, '/rest/v1/rpc/recruitos_apply_billing_refund_event');
  assert.equal(captured.body.p_tenant_id, tenantId);
  assert.equal(captured.body.p_actor_id, actorId);
  assert.equal(captured.body.p_event_type, 'refund_requested');
  assert.equal(captured.body.p_idempotency_key, 'billing-refund:' + refundId + ':requested');
});

test('refund events reject a mismatched idempotency key before persistence', async () => {
  let called = false;
  const repo = repository(async () => { called = true; return Response.json({}); });
  await assert.rejects(() => repo.appendRefundEvent({
    invoiceId, paymentReference,
    event: {
      type: 'refund_requested', refundId, actorId, amountPaise: 5000, currency: 'INR',
      idempotencyKey: 'wrong-key', reason: 'Customer requested a partial refund',
    },
  }), /idempotency key is invalid/);
  assert.equal(called, false);
});

test('refund event reads use tenant, invoice, payment and sequence filters', async () => {
  let captured;
  const row = { tenant_id: tenantId, invoice_id: invoiceId, payment_reference: paymentReference, sequence_no: 1 };
  const repo = repository(async (url, init) => {
    captured = { url, init };
    return Response.json([row]);
  });
  const result = await repo.listRefundEvents({ invoiceId, paymentReference, limit: 20 });
  assert.equal(result.events.length, 1);
  assert.equal(captured.url.searchParams.get('tenant_id'), 'eq.' + tenantId);
  assert.equal(captured.url.searchParams.get('invoice_id'), 'eq.' + invoiceId);
  assert.equal(captured.url.searchParams.get('payment_reference'), 'eq.' + paymentReference);
  assert.equal(captured.url.searchParams.get('order'), 'sequence_no.asc');
  assert.equal(captured.init.method, 'GET');
});

test('registry reads reject rows outside the configured tenant', async () => {
  const repo = repository(async () => Response.json([{
    tenant_id: '99999999-9999-4999-8999-999999999999',
    invoice_id: invoiceId, payment_reference: paymentReference, sequence_no: 1,
  }]));
  await assert.rejects(() => repo.listRefundEvents({ invoiceId, paymentReference }), /outside the requested tenant/);
});

test('billing registry maps SQL authorization and conflict states without exposing database messages', async () => {
  const repo = repository(async () => Response.json({ code: '23514', message: 'private database detail' }, { status: 400 }));
  await assert.rejects(
    () => repo.registerRefundAccount({
      invoiceId, paymentReference, registeredBy: actorId,
      currency: 'INR', paidAmountPaise: 11800, gstAmountPaise: 1800,
    }),
    (error) => error.status === 409 && error.code === '23514' && !error.message.includes('private database detail'),
  );
});

test('registry text inputs reject control characters before network access', async () => {
  let called = false;
  const repo = repository(async () => { called = true; return Response.json({}); });
  await assert.rejects(() => repo.registerVerifiedPayment({
    invoiceId, verifiedBy: actorId, paymentReference,
    providerCode: 'cashfree', providerOrderReference: 'order\nreference',
    currency: 'INR', paidAmountPaise: 11800, gstAmountPaise: 1800,
    paidAt: '2026-12-01T10:05:00.000Z', verificationReference: 'sandbox-status-001',
  }), /Provider order reference is invalid/);
  assert.equal(called, false);
});

test('invoice reads are constrained by the tenant-pinned UUID filter', async () => {
  let captured;
  const row = { tenant_id: tenantId, id: invoiceId, invoice_number: 'INV-2026-001' };
  const repo = repository(async (url) => { captured = url; return Response.json([row]); });
  const result = await repo.getInvoice({ invoiceId });
  assert.equal(result.id, invoiceId);
  assert.equal(captured.searchParams.get('tenant_id'), 'eq.' + tenantId);
  assert.equal(captured.searchParams.get('id'), 'eq.' + invoiceId);
});


test('invoice list is tenant-pinned, newest-first, bounded and read-only', async () => {
  let captured;
  const row = { tenant_id: tenantId, id: invoiceId, invoice_number: 'INV-2026-001' };
  const repo = repository(async (url, init) => {
    captured = { url, init };
    return Response.json([row]);
  });
  const result = await repo.listInvoices({ limit: 20 });
  assert.equal(result.invoices.length, 1);
  assert.equal(result.invoices[0].id, invoiceId);
  assert.equal(captured.url.pathname, '/rest/v1/billing_invoices');
  assert.equal(captured.url.searchParams.get('tenant_id'), 'eq.' + tenantId);
  assert.equal(captured.url.searchParams.get('order'), 'issued_at.desc');
  assert.equal(captured.url.searchParams.get('limit'), '21');
  assert.equal(captured.init.method, 'GET');
});

test('invoice list rejects out-of-tenant rows and invalid limits before network access', async () => {
  let called = false;
  const repo = repository(async () => {
    called = true;
    return Response.json([{ tenant_id: '99999999-9999-4999-8999-999999999999', id: invoiceId }]);
  });
  await assert.rejects(() => repo.listInvoices({ limit: 201 }), /between 1 and 200/);
  assert.equal(called, false);
  await assert.rejects(() => repo.listInvoices(), /outside the requested tenant/);
});

test('invoice refund-event list is tenant- and invoice-pinned without exposing a payment selector', async () => {
  let captured;
  const row = { tenant_id: tenantId, invoice_id: invoiceId, payment_reference: paymentReference, sequence_no: 1 };
  const repo = repository(async (url, init) => {
    captured = { url, init };
    return Response.json([row]);
  });
  const result = await repo.listInvoiceRefundEvents({ invoiceId, limit: 25 });
  assert.equal(result.events.length, 1);
  assert.equal(captured.url.searchParams.get('tenant_id'), 'eq.' + tenantId);
  assert.equal(captured.url.searchParams.get('invoice_id'), 'eq.' + invoiceId);
  assert.equal(captured.url.searchParams.has('payment_reference'), false);
  assert.equal(captured.url.searchParams.get('limit'), '26');
  assert.equal(captured.init.method, 'GET');
});


test('Cashfree refund provider evidence uses the tenant-owner RPC and exposes only safe event fields', async () => {
  let captured;
  const repo = repository(async (url, init) => {
    captured = { url: new URL(url), body: JSON.parse(init.body), init };
    return Response.json({
      events: [{
        id: '88888888-8888-4888-8888-888888888888',
        eventKind: 'refund_status',
        providerStatus: 'SUCCESS',
        amountPaise: 11800,
        currency: 'INR',
        eventTime: '2026-12-01T10:08:00+00:00',
        outcome: 'applied_success',
        receivedAt: '2026-12-01T10:08:01+00:00',
      }],
      truncated: false,
    });
  });
  const result = await repo.listInvoiceRefundProviderEvents({ invoiceId, actorId, limit: 20 });
  assert.equal(captured.url.pathname, '/rest/v1/rpc/recruitos_billing_refund_provider_events_read');
  assert.deepEqual(captured.body, {
    p_tenant_id: tenantId,
    p_actor_id: actorId,
    p_invoice_id: invoiceId,
    p_limit: 20,
  });
  assert.deepEqual(result.events[0], {
    id: '88888888-8888-4888-8888-888888888888',
    eventKind: 'refund_status',
    providerStatus: 'SUCCESS',
    amountPaise: 11800,
    currency: 'INR',
    eventTime: '2026-12-01T10:08:00.000Z',
    outcome: 'applied_success',
    receivedAt: '2026-12-01T10:08:01.000Z',
  });
  assert.equal(Object.hasOwn(result.events[0], 'cfPaymentId'), false);
  assert.equal(Object.hasOwn(result.events[0], 'providerRefundId'), false);
  assert.equal(captured.init.method, 'POST');
});

test('Cashfree refund provider evidence rejects invalid actors, extra provider identifiers and bad outcomes', async () => {
  let called = false;
  const repo = repository(async () => {
    called = true;
    return Response.json({ events: [], truncated: false });
  });
  await assert.rejects(() => repo.listInvoiceRefundProviderEvents({ invoiceId, actorId: 'not-a-uuid' }));
  assert.equal(called, false);

  const leakingRepo = repository(async () => Response.json({
    events: [{
      id: '88888888-8888-4888-8888-888888888888',
      eventKind: 'refund_status',
      providerStatus: 'SUCCESS',
      amountPaise: 11800,
      currency: 'INR',
      eventTime: '2026-12-01T10:08:00+00:00',
      outcome: 'applied_success',
      receivedAt: '2026-12-01T10:08:01+00:00',
      cfPaymentId: 'private-provider-reference',
    }],
    truncated: false,
  }));
  await assert.rejects(() => leakingRepo.listInvoiceRefundProviderEvents({ invoiceId, actorId }));
});

