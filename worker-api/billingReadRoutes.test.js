import test from 'node:test';
import assert from 'node:assert/strict';
import { handleBillingReadRoute } from './billingReadRoutes.js';

const owner = { id: '11111111-1111-4111-8111-111111111111', email: 'owner@example.test', active: true, isOwner: true };
const member = { id: '22222222-2222-4222-8222-222222222222', email: 'member@example.test', active: true, isOwner: false };
const planVersionId = '323e4567-e89b-42d3-a456-426614174000';
const invoiceId = '66666666-6666-4666-8666-666666666666';
const ledger = [
  { id: '33333333-3333-4333-8333-333333333333', type: 'included_grant', bucket: 'included', creditsDelta: 50, month: '2026-11', idempotencyKey: 'grant:2026-11', createdAt: '2026-11-01T00:00:00Z', expiresAt: '2026-12-01T00:00:00Z' },
  { id: '44444444-4444-4444-8444-444444444444', type: 'usage', bucket: 'included', creditsDelta: -3, month: '2026-11', idempotencyKey: 'usage:1', task: 'cv', createdAt: '2026-11-29T00:00:00Z' },
];
const defaultProjection = () => ({
  available: true,
  subscriptionAvailable: true,
  entitlementActive: true,
  subscription: {
    status: 'trialing', planVersionId, billingInterval: null, trialUsed: true,
    trialStartedAt: '2026-11-30T00:00:00Z', trialEndsAt: '2026-12-14T00:00:00Z',
    currentPeriodStart: null, currentPeriodEnd: null, graceEndsAt: null,
    cancelAtPeriodEnd: false, cancelledAt: null, revision: 1,
  },
  plan: {
    id: 'growth', name: 'Growth', status: 'active', version: 1, currency: 'INR',
    monthlyPricePaise: 149900, annualPricePaise: 1499000, includedAiCredits: 600,
    trialDays: 14, entitlements: { limits: { seats: 5, activeJobs: 30 }, features: { ats: 'full' } },
  },
  aiCredits: {
    month: '2026-11', includedCredits: 600, usedCredits: 3, remainingIncludedCredits: 597,
    byTask: { cv: 3 }, updatedAt: '2026-11-29T00:00:00Z',
    bucketBalances: { included: 597, purchased: null, admin: null, unmetered: null },
    enforcementEnabled: false,
  },
  entries: [{ id: ledger[1].id, type: 'usage', bucket: 'included', creditsDelta: -3, month: '2026-11', task: 'cv', createdAt: '2026-11-29T00:00:00Z' }],
  totalEntries: 2,
});
const draftCatalogue = () => ({ available: true, draft: true, version: 0, publicPlans: [] });

function harness({
  actor = member, session: sessionOverride, settings: settingsOverride, billingRegistry: billingRegistryOverride,
  billingProjection = defaultProjection(), catalogue = draftCatalogue(),
  ownerAssertion = async () => ({ allowed: true }), omitOwnerAssertion = false,
  failProjection = false, failCatalogue = false, failExpiry = false,
  expiryResult = { ok: true, changed: false, status: 'trialing', revision: 1 },
  trialResult = { ok: true, duplicate: false, status: 'trialing', trialEndsAt: '2026-12-14T00:00:00Z', revision: 2 },
  freeResult = { ok: true, duplicate: false, status: 'free', revision: 2 },
} = {}) {
  const writes = [];
  const calls = {
    storeReads: [], sessionReads: 0, ledgerReads: 0, ownerAssertions: [],
    billingProjectionReads: [], catalogueReads: [], expiryReconciliations: 0,
    trialStarts: [], freeSwitches: [], adjustments: [], invoiceListReads: [], invoiceDetails: [], paymentReads: [], refundReads: [], providerRefundReads: [],
  };
  const stores = {
    async readStore(key) {
      calls.storeReads.push(key);
      if (key === 'users') return [owner, member];
      if (key === 'settings') return settingsOverride ?? { billing: { planId: 'legacy-wrong-plan', enforcementEnabled: true, invoices: [{ id: 'INV-1' }] } };
      if (key === 'workspace') return { requirements: [{ status: 'Open' }, { status: 'Closed' }], candidates: [{ id: 'c1' }] };
      return {};
    },
    async writeStore(...args) { writes.push(args); },
  };
  const sessions = {
    async get() {
      calls.sessionReads += 1;
      return sessionOverride === undefined
        ? { userId: actor.id, expiresAt: Date.parse('2030-01-01T00:00:00.000Z') }
        : sessionOverride;
    },
    async revoke() {},
  };
  const aiCredits = {
    ...(!omitOwnerAssertion ? {
      async assertOwner({ actorId }) {
        calls.ownerAssertions.push(actorId);
        return ownerAssertion({ actorId });
      },
    } : {}),
    async readLedger({ limit }) {
      calls.ledgerReads += 1;
      assert.equal(limit, 10_000);
      return ledger;
    },
    async readBillingProjection({ actorId, limit }) {
      calls.billingProjectionReads.push({ actorId, limit });
      if (failProjection) throw new Error('billing projection unavailable');
      return billingProjection;
    },
    async readPublishedPlanCatalogue({ actorId }) {
      calls.catalogueReads.push(actorId);
      if (failCatalogue) throw new Error('catalogue unavailable');
      return catalogue;
    },
    async reconcileSubscriptionExpiry() {
      calls.expiryReconciliations += 1;
      if (failExpiry) throw new Error('expiry reconciliation unavailable');
      return expiryResult;
    },
    async startTrial(input) { calls.trialStarts.push(input); return trialResult; },
    async switchToFree(input) { calls.freeSwitches.push(input); return freeResult; },
    async adjustLedger(input) {
      calls.adjustments.push(input);
      return { duplicate: false, entry: { id: '55555555-5555-4555-8555-555555555555', ...input } };
    },
  };
  const billingRegistry = billingRegistryOverride === undefined ? {
    async listInvoices({ limit }) {
      calls.invoiceListReads.push(limit);
      return { invoices: [{
        tenant_id: '99999999-9999-4999-8999-999999999999',
        id: invoiceId, invoice_number: 'INV-2026-001', plan_code: 'agency', plan_version: 1,
        billing_period_start: '2026-12-01', billing_period_end: '2026-12-31', currency: 'INR',
        subtotal_paise: 10000, gst_amount_paise: 1800, total_amount_paise: 11800,
        issued_at: '2026-12-01T10:00:00.000Z', due_at: '2026-12-15T10:00:00.000Z',
        invoice_snapshot: { billTo: { legalName: 'Example Customer' }, lineItems: [{ description: 'Agency plan' }] },
        registered_by: owner.id, registered_at: '2026-12-01T10:00:00.000Z',
      }], truncated: false };
    },
    async getInvoice({ invoiceId: requested }) {
      calls.invoiceDetails.push(requested);
      return {
        tenant_id: '99999999-9999-4999-8999-999999999999',
        id: requested, invoice_number: 'INV-2026-001', plan_code: 'agency', plan_version: 1,
        billing_period_start: '2026-12-01', billing_period_end: '2026-12-31', currency: 'INR',
        subtotal_paise: 10000, gst_amount_paise: 1800, total_amount_paise: 11800,
        issued_at: '2026-12-01T10:00:00.000Z', due_at: '2026-12-15T10:00:00.000Z',
        invoice_snapshot: { billTo: { legalName: 'Example Customer' }, lineItems: [{ description: 'Agency plan' }] },
        registered_by: owner.id, registered_at: '2026-12-01T10:00:00.000Z',
      };
    },
    async listInvoicePayments({ invoiceId: requested, limit }) {
      calls.paymentReads.push({ invoiceId: requested, limit });
      return { payments: [{
        tenant_id: '99999999-9999-4999-8999-999999999999', invoice_id: requested,
        payment_reference: 'cf-payment-private', provider_order_reference: 'cf-order-private',
        provider_code: 'cashfree', currency: 'INR', paid_amount_paise: 11800,
        gst_amount_paise: 1800, paid_at: '2026-12-01T10:05:00.000Z',
        verified_by: owner.id, verification_reference: 'private-verification', registered_at: '2026-12-01T10:05:00.000Z',
      }], truncated: false };
    },
    async listInvoiceRefundEvents({ invoiceId: requested, limit }) {
      calls.refundReads.push({ invoiceId: requested, limit });
      return { events: [{
        tenant_id: '99999999-9999-4999-8999-999999999999', invoice_id: requested,
        payment_reference: 'cf-payment-private', refund_id: '77777777-7777-4777-8777-777777777777',
        sequence_no: 1, event_type: 'refund_requested', amount_paise: 11800, currency: 'INR',
        actor_id: owner.id, event_source: 'workspace_owner', idempotency_key: 'private-key', provider_refund_id: null,
        provider_idempotency_key: null, reason: 'Customer request', credit_note_reference: null,
        created_at: '2026-12-01T10:06:00.000Z',
      }], truncated: false };
    },
    async listInvoiceRefundProviderEvents({ invoiceId: requested, actorId, limit }) {
      calls.providerRefundReads.push({ invoiceId: requested, actorId, limit });
      return { events: [{
        id: '88888888-8888-4888-8888-888888888888',
        eventKind: 'refund_status',
        providerStatus: 'SUCCESS',
        amountPaise: 11800,
        currency: 'INR',
        eventTime: '2026-12-01T10:08:00.000Z',
        outcome: 'applied_success',
        receivedAt: '2026-12-01T10:08:01.000Z',
      }], truncated: false };
    },
  } : billingRegistryOverride;
  const provider = { ready: true, mode: 'sandbox' };
  return { stores, sessions, aiCredits, billingRegistry, provider, writes, calls };
}

function request(path, method = 'GET', origin = 'https://recruitos.example') {
  return new Request('https://recruitos.example' + path, {
    method,
    headers: { Cookie: 'recruitos_session=valid', Origin: origin },
  });
}
function jsonRequest(path, body, origin = 'https://recruitos.example') {
  return new Request('https://recruitos.example' + path, {
    method: 'POST',
    headers: { Cookie: 'recruitos_session=valid', Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

test('unknown durable sessions are rejected before reading the tenant user store', async () => {
  const h = harness({ session: null });
  const response = await handleBillingReadRoute(request('/api/billing/entitlements'), h);
  assert.equal(response.status, 401);
  assert.equal(h.calls.sessionReads, 1);
  assert.equal(h.calls.storeReads.length, 0);
});

test('billing entitlements remain available to active members without owner-only RPCs', async () => {
  const h = harness();
  const response = await handleBillingReadRoute(request('/api/billing/entitlements'), h);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.plan.id, 'free'); // legacy plan IDs are not accepted as a published catalogue
  assert.equal(body.usage.seats, 2);
  assert.equal(body.usage.activeJobs, 1);
  assert.equal(body.aiCredits.used, 3);
  assert.equal(body.enforcement.enabled, true);
  assert.equal(h.writes.length, 0);
  assert.equal(h.calls.ownerAssertions.length, 0);
});

test('subscription and AI ledger reads require the active workspace owner and use durable projections', async () => {
  const nonOwner = harness();
  assert.equal((await handleBillingReadRoute(request('/api/billing/subscription'), nonOwner)).status, 403);
  assert.equal((await handleBillingReadRoute(request('/api/billing/ai-ledger'), nonOwner)).status, 403);
  const h = harness({ actor: owner });
  const subscription = await handleBillingReadRoute(request('/api/billing/subscription'), h);
  assert.equal(subscription.status, 200);
  const body = await subscription.json();
  assert.equal(body.subscription.status, 'trialing');
  assert.equal(body.plan.id, 'growth');
  assert.equal(body.checkoutMode, 'sandbox');
  assert.equal(body.catalogue.draft, true);
  assert.equal(body.catalogue.version, 0);
  assert.equal(body.catalogue.publicPlans.length, 0);
  assert.ok(body.catalogue.proposedPlans.some((plan) => plan.id === 'growth'));
  assert.equal(body.checkoutAvailable, false);
  assert.equal(body.billingInvoices.length, 1);
  assert.equal(h.calls.expiryReconciliations, 1);
  assert.deepEqual(h.calls.billingProjectionReads[0], { actorId: owner.id, limit: 50 });
  assert.deepEqual(h.calls.catalogueReads, [owner.id]);

  const aiLedger = await handleBillingReadRoute(request('/api/billing/ai-ledger?limit=1'), h);
  assert.equal(aiLedger.status, 200);
  const ledgerBody = await aiLedger.json();
  assert.equal(ledgerBody.entries.length, 1);
  assert.equal(ledgerBody.totalEntries, 2);
  assert.equal(ledgerBody.summary.usedCredits, 3);
  assert.equal(ledgerBody.summary.balanceByBucket.included, 597);
  assert.equal(h.calls.billingProjectionReads[1].limit, 1);
  assert.equal(h.calls.ledgerReads, 0);
  assert.deepEqual(h.calls.ownerAssertions, [owner.id, owner.id]);
});

test('a stale owner snapshot cannot read billing after database membership is revoked', async () => {
  const h = harness({ actor: owner, ownerAssertion: async () => { throw Object.assign(new Error('revoked'), { status: 403 }); } });
  const response = await handleBillingReadRoute(request('/api/billing/subscription'), h);
  assert.equal(response.status, 403);
  assert.equal(h.calls.billingProjectionReads.length, 0);
  assert.equal(h.calls.catalogueReads.length, 0);
});

test('owner-only billing reads reject an assertion result that does not explicitly allow access', async () => {
  const h = harness({ actor: owner, ownerAssertion: async () => ({ allowed: false }) });
  const response = await handleBillingReadRoute(request('/api/billing/ai-ledger'), h);
  assert.equal(response.status, 403);
  assert.equal(h.calls.billingProjectionReads.length, 0);
});

test('owner-only billing reads fail closed when the atomic owner assertion is unavailable', async () => {
  const h = harness({ actor: owner, omitOwnerAssertion: true });
  const response = await handleBillingReadRoute(request('/api/billing/subscription'), h);
  assert.equal(response.status, 503);
  assert.equal(h.calls.billingProjectionReads.length, 0);
});

test('billing reads reject cross-origin requests and fail closed when the durable projection is unavailable', async () => {
  const crossOrigin = harness({ actor: owner });
  assert.equal((await handleBillingReadRoute(request('/api/billing/subscription', 'GET', 'https://evil.example'), crossOrigin)).status, 403);
  const unavailable = harness({ actor: owner, failProjection: true });
  assert.equal((await handleBillingReadRoute(request('/api/billing/ai-ledger'), unavailable)).status, 503);
  assert.equal(unavailable.calls.ledgerReads, 0);
});

test('subscription GET uses durable expiry reconciliation and ignores legacy JSON subscription state', async () => {
  const expiredProjection = defaultProjection();
  expiredProjection.subscription.status = 'expired';
  expiredProjection.subscription.trialEndsAt = '2026-11-29T00:00:00Z';
  const h = harness({
    actor: owner,
    billingProjection: expiredProjection,
    settings: { billing: { planId: 'professional', subscription: { status: 'active', planId: 'professional' }, invoices: [{ id: 'INV-2' }] } },
    expiryResult: { ok: true, changed: true, status: 'expired', revision: 2 },
  });
  const response = await handleBillingReadRoute(request('/api/billing/subscription'), h);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.subscription.status, 'expired');
  assert.equal(body.subscription.planId, 'free');
  assert.equal(body.plan.id, 'free');
  assert.equal(body.billingInvoices[0].id, 'INV-2');
  assert.equal(h.calls.expiryReconciliations, 1);
  assert.equal(h.calls.billingProjectionReads.length, 1);
  assert.deepEqual(h.calls.storeReads.filter((key) => key === 'settings'), ['settings']);
});

test('a non-expired durable trial remains unchanged after expiry reconciliation', async () => {
  const h = harness({ actor: owner, expiryResult: { ok: true, changed: false, status: 'trialing', revision: 1 } });
  const response = await handleBillingReadRoute(request('/api/billing/subscription'), h);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.subscription.status, 'trialing');
  assert.equal(body.subscription.trialExpired, false);
  assert.ok(body.subscription.daysRemaining > 0);
});

test('subscription reads fail closed if durable expiry reconciliation is unavailable', async () => {
  const h = harness({ actor: owner, failExpiry: true });
  const response = await handleBillingReadRoute(request('/api/billing/subscription'), h);
  assert.equal(response.status, 503);
  assert.equal(h.calls.billingProjectionReads.length, 0);
});

test('published catalogue still cannot enable checkout outside explicit Cashfree sandbox mode', async () => {
  const h = harness({ actor: owner, catalogue: {
    available: true, draft: false, version: 2,
    publicPlans: [{
      id: 'growth', name: 'Growth', versionId: planVersionId, version: 2, currency: 'INR',
      monthlyPricePaise: 149900, annualPricePaise: 1499000, includedAiCredits: 600,
      trialDays: 14, limits: {}, features: {}, signupEnabled: true,
      status: 'published', effectiveAt: '2026-11-30T00:00:00Z',
    }],
  } });
  h.provider.mode = 'production';
  const response = await handleBillingReadRoute(request('/api/billing/subscription'), h);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.checkoutAvailable, false);
  assert.equal(body.checkoutMode, null);
});

test('trial start uses a published signup-enabled immutable plan version and stable idempotency key', async () => {
  const published = {
    available: true, draft: false, version: 2,
    publicPlans: [{
      id: 'growth', name: 'Growth', versionId: planVersionId, version: 2, currency: 'INR',
      monthlyPricePaise: 149900, annualPricePaise: 1499000, monthlyPriceInr: 1499, annualPriceInr: 14990,
      includedAiCredits: 600, trialDays: 14, limits: {}, features: {}, signupEnabled: true,
      status: 'published', effectiveAt: '2026-11-30T00:00:00Z',
    }],
  };
  const h = harness({ actor: owner, catalogue: published });
  const response = await handleBillingReadRoute(jsonRequest('/api/billing/subscription', {
    action: 'start_trial', planId: 'growth', idempotencyKey: 'trial:12345678',
  }), h);
  assert.equal(response.status, 201);
  assert.deepEqual(h.calls.trialStarts, [{ actorId: owner.id, planVersionId, idempotencyKey: 'trial:12345678' }]);
});

test('trial start rejects draft or non-signup plans before the mutation RPC', async () => {
  const h = harness({ actor: owner, catalogue: {
    available: true, draft: false, version: 2,
    publicPlans: [{ id: 'growth', name: 'Growth', versionId: planVersionId, version: 2, signupEnabled: false, trialDays: 14 }],
  } });
  const response = await handleBillingReadRoute(jsonRequest('/api/billing/subscription', {
    action: 'start_trial', planId: 'growth', idempotencyKey: 'trial:12345678',
  }), h);
  assert.equal(response.status, 409);
  assert.equal(h.calls.trialStarts.length, 0);
});

test('switch to Free uses the published zero-price plan version and idempotency key', async () => {
  const published = {
    available: true, draft: false, version: 2,
    publicPlans: [{
      id: 'free', name: 'Free', versionId: planVersionId, version: 2, currency: 'INR',
      monthlyPricePaise: 0, annualPricePaise: 0, monthlyPriceInr: 0, annualPriceInr: 0,
      includedAiCredits: 50, trialDays: 0, limits: {}, features: {}, signupEnabled: false,
      status: 'published', effectiveAt: '2026-11-30T00:00:00Z',
    }],
  };
  const h = harness({ actor: owner, catalogue: published });
  const response = await handleBillingReadRoute(jsonRequest('/api/billing/subscription', {
    action: 'switch_to_free', idempotencyKey: 'free:12345678',
  }), h);
  assert.equal(response.status, 200);
  assert.deepEqual(h.calls.freeSwitches, [{ actorId: owner.id, planVersionId, idempotencyKey: 'free:12345678' }]);
});

test('paid plan mutation remains blocked until Cashfree webhook reconciliation', async () => {
  const h = harness({ actor: owner });
  const response = await handleBillingReadRoute(jsonRequest('/api/billing/subscription', {
    action: 'change_plan', planId: 'growth', idempotencyKey: 'plan:12345678',
  }), h);
  assert.equal(response.status, 409);
  assert.equal(h.calls.trialStarts.length, 0);
  assert.equal(h.calls.freeSwitches.length, 0);
});

test('AI credit adjustment is owner-only, same-origin and sends the session actor with a stable idempotency key', async () => {
  const h = harness({ actor: owner });
  const response = await handleBillingReadRoute(jsonRequest('/api/billing/ai-ledger', {
    creditsDelta: 25, reason: 'Verified billing correction', idempotencyKey: '123e4567-e89b-42d3-a456-426614174003',
  }), h);
  assert.equal(response.status, 201);
  assert.deepEqual(h.calls.adjustments, [{
    creditsDelta: 25, reason: 'Verified billing correction', actorId: owner.id,
    idempotencyKey: 'admin-adjustment:123e4567-e89b-42d3-a456-426614174003',
  }]);
});

test('AI credit adjustment rejects non-owners, cross-origin requests and invalid payloads before the RPC', async () => {
  const nonOwner = harness();
  assert.equal((await handleBillingReadRoute(jsonRequest('/api/billing/ai-ledger', {
    creditsDelta: 25, reason: 'Verified billing correction', idempotencyKey: '123e4567-e89b-42d3-a456-426614174003',
  }), nonOwner)).status, 403);
  assert.equal(nonOwner.calls.adjustments.length, 0);

  const crossOrigin = harness({ actor: owner });
  assert.equal((await handleBillingReadRoute(jsonRequest('/api/billing/ai-ledger', {
    creditsDelta: 25, reason: 'Verified billing correction', idempotencyKey: '123e4567-e89b-42d3-a456-426614174003',
  }, 'https://evil.example'), crossOrigin)).status, 403);
  assert.equal(crossOrigin.calls.adjustments.length, 0);

  const invalid = harness({ actor: owner });
  assert.equal((await handleBillingReadRoute(jsonRequest('/api/billing/ai-ledger', {
    creditsDelta: 0, reason: 'No change', idempotencyKey: '123e4567-e89b-42d3-a456-426614174003',
  }), invalid)).status, 400);
  assert.equal(invalid.calls.adjustments.length, 0);
});

test('AI credit adjustment returns a retry-safe conflict when the atomic repository rejects idempotency reuse', async () => {
  const h = harness({ actor: owner });
  h.aiCredits.adjustLedger = async () => { throw Object.assign(new Error('idempotency conflict'), { status: 409 }); };
  const response = await handleBillingReadRoute(jsonRequest('/api/billing/ai-ledger', {
    creditsDelta: 25, reason: 'Verified billing correction', idempotencyKey: '123e4567-e89b-42d3-a456-426614174003',
  }), h);
  assert.equal(response.status, 409);
  assert.equal((await response.json()).code, 'AI_CREDIT_ADJUSTMENT_UNAVAILABLE');
});


test('issued invoice list is owner-only, bounded and omits tenant and registrar identifiers', async () => {
  const memberHarness = harness();
  const denied = await handleBillingReadRoute(request('/api/billing/invoices'), memberHarness);
  assert.equal(denied.status, 403);
  assert.equal(memberHarness.calls.invoiceListReads.length, 0);

  const h = harness({ actor: owner });
  const response = await handleBillingReadRoute(request('/api/billing/invoices?limit=20'), h);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.invoices[0].invoiceNumber, 'INV-2026-001');
  assert.equal(body.invoices[0].totalAmountPaise, 11800);
  assert.equal(Object.hasOwn(body.invoices[0], 'tenant_id'), false);
  assert.equal(Object.hasOwn(body.invoices[0], 'registered_by'), false);
  assert.deepEqual(h.calls.invoiceListReads, [20]);
});

test('invoice detail returns safe payment and refund projections without provider references or actor IDs', async () => {
  const h = harness({ actor: owner });
  const response = await handleBillingReadRoute(request('/api/billing/invoices/' + invoiceId), h);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.invoice.id, invoiceId);
  assert.equal(body.payments[0].providerCode, 'cashfree');
  assert.equal(body.payments[0].paidAmountPaise, 11800);
  assert.equal(Object.hasOwn(body.payments[0], 'payment_reference'), false);
  assert.equal(Object.hasOwn(body.payments[0], 'verified_by'), false);
  assert.equal(body.refunds[0].eventType, 'refund_requested');
  assert.equal(body.refunds[0].amountPaise, 11800);
  assert.equal(body.refunds[0].eventSource, 'workspace_owner');
  assert.equal(Object.hasOwn(body.refunds[0], 'actor_id'), false);
  assert.equal(Object.hasOwn(body.refunds[0], 'provider_refund_id'), false);
  assert.equal(body.providerRefundEvents[0].providerStatus, 'SUCCESS');
  assert.equal(body.providerRefundEvents[0].outcome, 'applied_success');
  assert.equal(body.providerRefundEvents[0].attentionRequired, false);
  assert.equal(Object.hasOwn(body.providerRefundEvents[0], 'cf_payment_id'), false);
  assert.deepEqual(h.calls.providerRefundReads, [{ invoiceId, actorId: owner.id, limit: 100 }]);
  assert.deepEqual(h.calls.invoiceDetails, [invoiceId]);
  assert.deepEqual(h.calls.paymentReads, [{ invoiceId, limit: 100 }]);
  assert.deepEqual(h.calls.refundReads, [{ invoiceId, limit: 200 }]);
});

test('invoice details fail closed when the registry is unavailable or the path is malformed', async () => {
  const h = harness({ actor: owner, billingRegistry: null });
  const unavailable = await handleBillingReadRoute(request('/api/billing/invoices'), h);
  assert.equal(unavailable.status, 503);
  const malformed = await handleBillingReadRoute(request('/api/billing/invoices/not-a-uuid'), h);
  assert.equal(malformed.status, 404);
});

test('billing entitlements use their own scoped settings snapshot and remain readable', async () => {
  const h = harness();
  const response = await handleBillingReadRoute(request('/api/billing/entitlements'), h);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.plan.id, 'free');
  assert.equal(body.usage.seats, 2);
  assert.equal(h.calls.storeReads.includes('settings'), true);
});


test('invoice registry reads fail closed when a cached Owner has been revoked', async () => {
  const h = harness({
    actor: owner,
    ownerAssertion: async () => { throw Object.assign(new Error('revoked'), { status: 403 }); },
  });
  const response = await handleBillingReadRoute(request('/api/billing/invoices'), h);
  assert.equal(response.status, 403);
  assert.equal(h.calls.invoiceListReads.length, 0);
  assert.equal(h.calls.invoiceDetails.length, 0);
});


test('invoice provider evidence marks contradictory terminal outcomes for billing review', async () => {
  const h = harness({ actor: owner });
  h.billingRegistry.listInvoiceRefundProviderEvents = async ({ invoiceId: requested, actorId }) => ({
    events: [{
      id: '99999999-9999-4999-8999-999999999999',
      eventKind: 'refund_status',
      providerStatus: 'CANCELLED',
      amountPaise: 11800,
      currency: 'INR',
      eventTime: '2026-12-01T10:09:00.000Z',
      outcome: 'conflict',
      receivedAt: '2026-12-01T10:09:01.000Z',
    }],
    truncated: false,
  });
  const response = await handleBillingReadRoute(request('/api/billing/invoices/' + invoiceId), h);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.providerRefundEvents[0].outcome, 'conflict');
  assert.equal(body.providerRefundEvents[0].attentionRequired, true);
  assert.equal(Object.hasOwn(body.providerRefundEvents[0], 'providerRefundId'), false);
});

test('billing refund projection identifies Cashfree webhook outcomes without exposing actor identifiers', async () => {
  const h = harness({ actor: owner });
  h.billingRegistry.listInvoiceRefundEvents = async ({ invoiceId: requested }) => ({
    events: [{
      tenant_id: '99999999-9999-4999-8999-999999999999',
      invoice_id: requested,
      payment_reference: 'cf-payment-private',
      refund_id: '77777777-7777-4777-8777-777777777777',
      sequence_no: 4,
      event_type: 'refund_succeeded',
      amount_paise: 11800,
      currency: 'INR',
      actor_id: null,
      event_source: 'cashfree_webhook',
      idempotency_key: 'private-key',
      provider_refund_id: 'refund_00912',
      reason: null,
      credit_note_reference: null,
      created_at: '2026-12-01T10:10:00.000Z',
    }],
    truncated: false,
  });
  const response = await handleBillingReadRoute(request('/api/billing/invoices/' + invoiceId), h);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.refunds[0].eventType, 'refund_succeeded');
  assert.equal(body.refunds[0].eventSource, 'cashfree_webhook');
  assert.equal(Object.hasOwn(body.refunds[0], 'actor_id'), false);
  assert.equal(Object.hasOwn(body.refunds[0], 'actorId'), false);
  assert.equal(Object.hasOwn(body.refunds[0], 'provider_refund_id'), false);
});
