import test from 'node:test';
import assert from 'node:assert/strict';
import { handleBillingReadRoute } from './billingReadRoutes.js';

const owner = { id: '11111111-1111-4111-8111-111111111111', email: 'owner@example.test', active: true, isOwner: true };
const member = { id: '22222222-2222-4222-8222-222222222222', email: 'member@example.test', active: true, isOwner: false };
const ledger = [
  { id: '33333333-3333-4333-8333-333333333333', type: 'included_grant', bucket: 'included', creditsDelta: 50, month: '2026-11', idempotencyKey: 'grant:2026-11', createdAt: '2026-11-01T00:00:00Z', expiresAt: '2026-12-01T00:00:00Z' },
  { id: '44444444-4444-4444-8444-444444444444', type: 'usage', bucket: 'included', creditsDelta: -3, month: '2026-11', task: 'cv', idempotencyKey: 'usage:1', createdAt: '2026-11-29T00:00:00Z' },
];
function harness({ actor = member, failLedger = false, session: sessionOverride } = {}) {
  const writes = [];
  const calls = { storeReads: 0, sessionReads: 0 };
  const stores = {
    async readStore(key) {
      calls.storeReads += 1;
      if (key === 'users') return [owner, member];
      if (key === 'settings') return { billing: { planId: 'growth', enforcementEnabled: true, invoices: [{ id: 'INV-1' }] } };
      if (key === 'workspace') return { requirements: [{ status: 'Open' }, { status: 'Closed' }], candidates: [{ id: 'c1' }] };
      return {};
    },
    async writeStore(...args) { writes.push(args); },
  };
  const sessions = { async get() { calls.sessionReads += 1; return sessionOverride === undefined ? { userId: actor.id, expiresAt: Date.now() + 60_000 } : sessionOverride; }, async revoke() {} };
  const aiCredits = {
    async readLedger({ limit }) { if (failLedger) throw new Error('ledger unavailable'); assert.equal(limit, 10_000); return ledger; },
    async adjustLedger(input) { calls.adjustments ||= []; calls.adjustments.push(input); return { duplicate: false, entry: { id: '55555555-5555-4555-8555-555555555555', ...input } }; },
  };
  const provider = { ready: true, mode: 'sandbox' };
  return { stores, sessions, aiCredits, provider, writes, calls };
}
function request(path, method = 'GET', origin = 'https://recruitos.example') {
  return new Request('https://recruitos.example' + path, { method, headers: { Cookie: 'recruitos_session=valid', Origin: origin } });
}
function adjustmentRequest(body, origin = 'https://recruitos.example') {
  return new Request('https://recruitos.example/api/billing/ai-ledger', {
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
  assert.equal(h.calls.storeReads, 0);
});

test('billing entitlements are available to authenticated members and never write on GET', async () => {
  const h = harness();
  const response = await handleBillingReadRoute(request('/api/billing/entitlements'), h);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.plan.id, 'growth');
  assert.equal(body.usage.seats, 2);
  assert.equal(body.usage.activeJobs, 1);
  assert.equal(body.aiCredits.used, 3);
  assert.equal(body.aiCredits.remaining, Number(body.aiCredits.limit) - 3);
  assert.equal(body.enforcement.enabled, true);
  assert.equal(h.writes.length, 0);
});

test('subscription and AI ledger reads require the active workspace owner', async () => {
  const h = harness();
  assert.equal((await handleBillingReadRoute(request('/api/billing/subscription'), h)).status, 403);
  assert.equal((await handleBillingReadRoute(request('/api/billing/ai-ledger'), h)).status, 403);
  const ownerHarness = harness({ actor: owner });
  const subscription = await handleBillingReadRoute(request('/api/billing/subscription'), ownerHarness);
  assert.equal(subscription.status, 200);
  const subscriptionBody = await subscription.json();
  assert.equal(subscriptionBody.checkoutMode, 'sandbox');
  assert.equal(subscriptionBody.billingInvoices.length, 1);
  const aiLedger = await handleBillingReadRoute(request('/api/billing/ai-ledger?limit=1'), ownerHarness);
  assert.equal(aiLedger.status, 200);
  const ledgerBody = await aiLedger.json();
  assert.equal(ledgerBody.entries.length, 1);
  assert.equal(ledgerBody.totalEntries, 2);
});

test('billing read routes reject cross-origin requests and fail closed on ledger outage', async () => {
  const h = harness({ actor: owner });
  assert.equal((await handleBillingReadRoute(request('/api/billing/subscription', 'GET', 'https://evil.example'), h)).status, 403);
  const failed = harness({ failLedger: true });
  assert.equal((await handleBillingReadRoute(request('/api/billing/entitlements'), failed)).status, 503);
  assert.equal(failed.writes.length, 0);
});
