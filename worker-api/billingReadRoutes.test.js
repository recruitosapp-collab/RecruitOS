import test from 'node:test';
import assert from 'node:assert/strict';
import { handleBillingReadRoute } from './billingReadRoutes.js';

const owner = { id: 'f1c5e3d0-5b2a-4d4e-8f10-112233445566', name: 'Owner', roleId: 'owner', isOwner: true, active: true };
const member = { id: '9d2aa51c-c29c-4602-8d2c-60a19c482218', name: 'Member', roleId: 'viewer', isOwner: false, active: true };
const token = 'session-token-abcdefghijklmnopqrstuvwxyz';
const month = '2026-11';
function request(path, method = 'GET', body, headers = {}) {
  return new Request(`https://recruitos.test${path}`, {
    method,
    headers: { Cookie: 'recruitos_session=' + token, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}
function harness({ actor = owner, users = [owner, member], settings = { billing: { planId: 'growth', enforcementEnabled: true } }, workspace = { requirements: [{ id: 'job-1', status: 'Open' }] }, ledger = [] } = {}) {
  const data = { users, settings, workspace, 'audit-events': [], aiLedger: ledger };
  const stores = {
    async readStore(key) { return data[key] ?? null; },
    async writeStore(key, value) { data[key] = value; },
    async readAiCreditLedger() { return data.aiLedger; },
    async adjustAiCreditLedger({ creditsDelta, reason, actorId, idempotencyKey }) {
      const existing = data.aiLedger.find((entry) => entry.idempotencyKey === idempotencyKey);
      if (existing) return { duplicate: true, entry: existing };
      const entry = {
        id: 'adjustment-' + (data.aiLedger.length + 1), type: 'admin_adjustment', bucket: 'admin',
        creditsDelta, month, idempotencyKey, reason, actorId,
        createdAt: '2026-11-24T12:00:00.000Z',
      };
      data.aiLedger = [...data.aiLedger, entry];
      return { duplicate: false, entry };
    },
  };
  const sessions = { async get() { return { userId: actor.id, expiresAt: Date.now() + 60_000 }; }, async revoke() {} };
  return { data, stores, sessions };
}
const fixedNow = () => Date.parse('2026-11-24T12:00:00.000Z');

test('GET entitlements includes plan access, usage and tenant AI credit balances', async () => {
  const h = harness({ ledger: [
    { id: 'grant-1', type: 'included_grant', bucket: 'included', creditsDelta: 100, month, idempotencyKey: 'grant', createdAt: '2026-11-01T00:00:00.000Z', expiresAt: '2026-12-01T00:00:00.000Z' },
    { id: 'usage-1', type: 'usage', bucket: 'included', creditsDelta: -2, month, task: 'candidate_summary', idempotencyKey: 'usage', createdAt: '2026-11-24T10:00:00.000Z' },
  ] });
  const response = await handleBillingReadRoute(request('/api/billing/entitlements'), { ...h, now: fixedNow });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.plan.id, 'growth');
  assert.equal(body.usage.seats, 2);
  assert.equal(body.usage.activeJobs, 1);
  assert.equal(body.aiCredits.used, 2);
  assert.equal(body.aiCredits.byTask.candidate_summary, 2);
  assert.equal(body.aiCredits.ledger.balanceByBucket.included, 98);
  assert.equal(body.enforcement.enabled, true);
});

test('GET entitlements expires an overdue trial and records an audit event', async () => {
  const h = harness({ settings: { billing: { planId: 'growth', subscription: {
    status: 'trialing', planId: 'growth', trialUsed: true,
    trialStartedAt: '2026-11-01T00:00:00.000Z', trialEndsAt: '2026-11-10T00:00:00.000Z',
  } } } });
  const response = await handleBillingReadRoute(request('/api/billing/entitlements'), { ...h, now: fixedNow });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.subscription.status, 'expired');
  assert.equal(h.data.settings.billing.planId, 'free');
  assert.equal(h.data['audit-events'][0].action, 'expired');
});

test('owner reads subscription details and trial policy without falsely advertising checkout', async () => {
  const h = harness();
  const response = await handleBillingReadRoute(request('/api/billing/subscription'), { ...h, now: fixedNow });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.plan.id, 'growth');
  assert.equal(body.checkoutAvailable, false);
  assert.equal(body.trialPolicy.days, 14);
  assert.ok(Array.isArray(body.publicPlans));
});

test('owner can start a one-time trial and cannot start another trial after use', async () => {
  const h = harness({ settings: { billing: { planId: 'free' } } });
  const response = await handleBillingReadRoute(request('/api/billing/subscription', 'POST', { action: 'start_trial', planId: 'growth' }), { ...h, now: fixedNow });
  assert.equal(response.status, 201);
  assert.equal(h.data.settings.billing.subscription.status, 'trialing');
  assert.equal(h.data.settings.billing.subscription.planId, 'growth');
  const repeated = await handleBillingReadRoute(request('/api/billing/subscription', 'POST', { action: 'start_trial', planId: 'growth' }), { ...h, now: fixedNow });
  assert.equal(repeated.status, 409);
});

test('owner can switch to free but paid activation still requires verified checkout', async () => {
  const h = harness();
  const paid = await handleBillingReadRoute(request('/api/billing/subscription', 'POST', { action: 'change_plan', planId: 'professional' }), { ...h, now: fixedNow });
  assert.equal(paid.status, 409);
  const free = await handleBillingReadRoute(request('/api/billing/subscription', 'POST', { action: 'switch_to_free' }), { ...h, now: fixedNow });
  assert.equal(free.status, 200);
  assert.equal(h.data.settings.billing.subscription.planId, 'free');
});

test('only owner can manage subscription; payment gateway actions fall back to legacy API', async () => {
  const nonOwner = { ...member, isOwner: false };
  const h = harness({ actor: nonOwner, users: [owner, nonOwner] });
  const denied = await handleBillingReadRoute(request('/api/billing/subscription'), { ...h, now: fixedNow });
  assert.equal(denied.status, 403);
  const fallback = harness();
  assert.equal(await handleBillingReadRoute(request('/api/billing/subscription', 'POST', { action: 'start_checkout' }), { ...fallback, now: fixedNow }), null);
});

test('falls back before user migration and rejects cross-origin billing requests', async () => {
  const h = harness();
  h.stores.readStore = async (key) => key === 'users' ? null : h.data[key] ?? null;
  assert.equal(await handleBillingReadRoute(request('/api/billing/entitlements'), { ...h, now: fixedNow }), null);
  const blocked = await handleBillingReadRoute(request('/api/billing/entitlements', 'GET', undefined, { Origin: 'https://attacker.example' }), { ...harness(), now: fixedNow });
  assert.equal(blocked.status, 403);
});

test('owner reads the newest AI credit ledger entries with a bounded limit', async () => {
  const ledger = Array.from({ length: 60 }, (_, index) => ({
    id: String(index), type: 'usage', bucket: 'included', creditsDelta: -1,
    month, idempotencyKey: 'key-' + index, createdAt: '2026-11-24T12:00:00.000Z',
  }));
  const h = harness({ ledger });
  const response = await handleBillingReadRoute(request('/api/billing/ai-ledger?limit=10'), { ...h, now: fixedNow });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.entries.length, 10);
  assert.equal(body.entries[0].id, '59');
  assert.equal(body.entries.at(-1).id, '50');
  assert.equal(body.totalEntries, 60);
});

test('AI credit ledger reads remain owner-only', async () => {
  const nonOwner = { ...member, isOwner: false };
  const h = harness({ actor: nonOwner, users: [owner, nonOwner] });
  const response = await handleBillingReadRoute(request('/api/billing/ai-ledger'), { ...h, now: fixedNow });
  assert.equal(response.status, 403);
});


test('workspace owner adjusts AI credits through the idempotent ledger and one audit event', async () => {
  const h = harness();
  const payload = { creditsDelta: 25, reason: 'Support credit grant', idempotencyKey: 'test-adjustment-001' };
  const first = await handleBillingReadRoute(request('/api/billing/ai-ledger', 'POST', payload), { ...h, now: fixedNow });
  assert.equal(first.status, 201);
  const firstBody = await first.json();
  assert.equal(firstBody.ok, true);
  assert.equal(firstBody.duplicate, false);
  assert.equal(firstBody.entry.creditsDelta, 25);
  assert.equal(firstBody.entry.bucket, 'admin');
  assert.equal(firstBody.entry.idempotencyKey, 'admin-adjustment:test-adjustment-001');
  assert.equal(firstBody.summary.balanceByBucket.admin, 25);
  assert.equal(h.data['audit-events'].filter((event) => event.entityType === 'AI credit ledger' && event.action === 'adjusted').length, 1);

  const duplicate = await handleBillingReadRoute(request('/api/billing/ai-ledger', 'POST', payload), { ...h, now: fixedNow });
  assert.equal(duplicate.status, 200);
  const duplicateBody = await duplicate.json();
  assert.equal(duplicateBody.duplicate, true);
  assert.equal(duplicateBody.entry.id, firstBody.entry.id);
  assert.equal(h.data.aiLedger.length, 1);
  assert.equal(h.data['audit-events'].filter((event) => event.entityType === 'AI credit ledger' && event.action === 'adjusted').length, 1);
});

test('AI credit adjustments reject non-owners and invalid amounts or reasons', async () => {
  const nonOwner = { ...member, isOwner: false };
  const deniedHarness = harness({ actor: nonOwner, users: [owner, nonOwner] });
  const denied = await handleBillingReadRoute(request('/api/billing/ai-ledger', 'POST', { creditsDelta: 10, reason: 'Support' }), { ...deniedHarness, now: fixedNow });
  assert.equal(denied.status, 403);

  const h = harness();
  for (const payload of [
    { creditsDelta: 0, reason: 'Valid support reason' },
    { creditsDelta: 10_001, reason: 'Valid support reason' },
    { creditsDelta: 1.5, reason: 'Valid support reason' },
    { creditsDelta: 10, reason: 'x' },
  ]) {
    const response = await handleBillingReadRoute(request('/api/billing/ai-ledger', 'POST', payload), { ...h, now: fixedNow });
    assert.equal(response.status, 400);
  }
  assert.equal(h.data.aiLedger.length, 0);
  assert.equal(h.data['audit-events'].length, 0);
});
