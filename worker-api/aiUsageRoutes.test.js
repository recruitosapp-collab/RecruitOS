import test from 'node:test';
import assert from 'node:assert/strict';
import { handleAiUsageRoute } from './aiUsageRoutes.js';

const user = { id: 'user-1', name: 'Owner', email: 'owner@example.test', roleId: 'owner', isOwner: true, active: true };
const roles = [{ id: 'owner', name: 'Agency Owner', modules: ['AI Assistant'] }];
const generationId = 'f1c5e3d0-5b2a-4d4e-8f10-112233445566';
const token = 'durable-session-token';
const now = () => Date.parse('2026-11-25T00:00:00.000Z');

function request(body, headers = {}) {
  return new Request('https://recruitos.test/api/ai/usage', {
    method: 'POST',
    headers: { Cookie: 'recruitos_session=' + token, Origin: 'https://recruitos.test', 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

function reservationEntry(overrides = {}) {
  return {
    id: 'reservation-1', type: 'reservation', bucket: 'included', creditsDelta: -1,
    month: '2026-11', task: 'cv', idempotencyKey: 'ai-reservation:' + generationId,
    referenceId: generationId, createdAt: '2026-11-25T00:00:00.000Z',
    ...overrides,
  };
}

function usageEntry() {
  return {
    id: 'usage-1', type: 'usage', bucket: 'included', creditsDelta: -1,
    month: '2026-11', task: 'cv', idempotencyKey: 'ai-generation:' + generationId,
    referenceId: generationId, createdAt: '2026-11-25T00:00:01.000Z',
  };
}

function releaseEntry() {
  return {
    id: 'release-1', type: 'reservation_release', bucket: 'included', creditsDelta: 1,
    month: '2026-11', task: 'cv', idempotencyKey: 'ai-reservation-release:' + generationId,
    referenceId: generationId, createdAt: '2026-11-25T00:00:01.000Z',
  };
}

function harness({
  actor = user,
  settings = { billing: { planId: 'free', enforcementEnabled: true } },
  reserveResult = { duplicate: false, status: 'reserved', entry: reservationEntry() },
  settleResult = { duplicate: false, status: 'settled', entry: usageEntry() },
  releaseResult = { duplicate: false, status: 'released', entry: releaseEntry() },
  users = [actor],
} = {}) {
  const writes = [];
  const calls = [];
  const stores = {
    async readStore(key) {
      if (key === 'users') return users;
      if (key === 'roles') return roles;
      if (key === 'settings') return settings;
      if (key === 'audit-events') return [];
      return [];
    },
    async writeStore(key, value) { writes.push({ key, value }); },
    async reserveAiCredit(input) { calls.push({ action: 'reserve', input }); return reserveResult; },
    async settleAiCredit(input) { calls.push({ action: 'settle', input }); return settleResult; },
    async releaseAiCredit(input) { calls.push({ action: 'release', input }); return releaseResult; },
  };
  const sessions = {
    async get(value) { assert.equal(value, token); return { userId: actor.id, expiresAt: now() + 60_000 }; },
    async revoke() {},
  };
  return { stores, sessions, writes, calls };
}

test('reserves one tenant credit before local Ollama inference and audits the hold', async () => {
  const h = harness();
  const response = await handleAiUsageRoute(request({ action: 'reserve', task: 'cv', generationId }), { ...h, now });
  assert.equal(response.status, 201);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.action, 'reserve');
  assert.equal(body.status, 'reserved');
  assert.equal(body.entry.type, 'reservation');
  assert.deepEqual(h.calls[0], {
    action: 'reserve',
    input: {
      month: '2026-11', task: 'cv', generationId, credits: 1,
      includedCredits: 50, priorUsageCredits: 0, enforcementEnabled: true, actorId: user.id,
    },
  });
  assert.equal(h.writes[0].value[0].action, 'reserved');
  assert.equal(JSON.stringify(h.writes).includes('CV TEXT'), false);
});

test('settles only the existing reservation and records generated-draft audit metadata', async () => {
  const h = harness();
  const response = await handleAiUsageRoute(request({ action: 'settle', task: 'cv', generationId }), { ...h, now });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.status, 'settled');
  assert.equal(body.entry.type, 'usage');
  assert.deepEqual(h.calls[0], { action: 'settle', input: { task: 'cv', generationId, actorId: user.id } });
  assert.deepEqual(h.writes.map((write) => write.value[0].action), ['settled', 'generated']);
});

test('releases only a pre-success reservation with a server-owned reason', async () => {
  const h = harness();
  const response = await handleAiUsageRoute(request({ action: 'release', task: 'cv', generationId, reason: 'Ollama failed before a usable response', approvalReference: 'OWNER-REVIEW-2026-11-26' }), { ...h, now });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.status, 'released');
  assert.equal(body.entry.type, 'reservation_release');
  assert.equal(h.calls[0].input.reason, 'Ollama failed before a usable response');
  assert.equal(h.calls[0].input.approvalReference, 'OWNER-REVIEW-2026-11-26');
  assert.equal(h.calls[0].input.actorId, user.id);
  assert.equal(h.writes[0].value[0].action, 'released');
});

test('denies unauthenticated, unauthorized and cross-origin AI credit operations', async () => {
  const noCookie = await handleAiUsageRoute(new Request('https://recruitos.test/api/ai/usage', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'reserve', task: 'cv', generationId }),
  }), harness());
  assert.equal(noCookie.status, 401);
  const denied = harness({ actor: { ...user, isOwner: false, roleId: 'viewer' } });
  assert.equal((await handleAiUsageRoute(request({ action: 'reserve', task: 'cv', generationId }), { ...denied, now })).status, 403);
  assert.equal((await handleAiUsageRoute(request({ action: 'reserve', task: 'cv', generationId }, { Origin: 'https://attacker.example' }), { ...harness(), now })).status, 403);
});

test('rejects missing actions and malformed generation identifiers before calling billing RPCs', async () => {
  const h = harness();
  assert.equal((await handleAiUsageRoute(request({ task: 'cv', generationId }), { ...h, now })).status, 400);
  assert.equal((await handleAiUsageRoute(request({ action: 'reserve', task: 'cv', generationId: 'not-a-uuid' }), { ...h, now })).status, 400);
  assert.equal(h.calls.length, 0);
});

test('returns exhausted credits and duplicate reservations without starting generation', async () => {
  const exhausted = harness({ reserveResult: { blocked: true, availableCredits: 0 } });
  const blocked = await handleAiUsageRoute(request({ action: 'reserve', task: 'cv', generationId }), { ...exhausted, now });
  assert.equal(blocked.status, 429);
  assert.equal((await blocked.json()).code, 'AI_CREDITS_EXHAUSTED');
  const duplicate = harness({ reserveResult: { duplicate: true, status: 'reserved', entry: reservationEntry() } });
  const conflict = await handleAiUsageRoute(request({ action: 'reserve', task: 'cv', generationId }), { ...duplicate, now });
  assert.equal(conflict.status, 409);
  assert.equal((await conflict.json()).state, 'reserved');
});

test('preserves explicit unlimited Enterprise credits on reservation', async () => {
  const h = harness({ settings: { billing: { planId: 'enterprise', enforcementEnabled: true } } });
  const response = await handleAiUsageRoute(request({ action: 'reserve', task: 'cv', generationId }), { ...h, now });
  assert.equal(response.status, 201);
  assert.equal(h.calls[0].input.includedCredits, null);
});

test('rejects malformed entitlements and fails closed when the reservation RPC is unavailable', async () => {
  const malformed = harness({ settings: { billing: { planId: 'free', entitlementOverrides: { includedAiCredits: 'unlimited' }, enforcementEnabled: true } } });
  const invalid = await handleAiUsageRoute(request({ action: 'reserve', task: 'cv', generationId }), { ...malformed, now });
  assert.equal(invalid.status, 503);
  assert.equal(malformed.calls.length, 0);
  const unavailable = harness();
  unavailable.stores.reserveAiCredit = async () => { throw new Error('RPC not installed'); };
  const failed = await handleAiUsageRoute(request({ action: 'reserve', task: 'cv', generationId }), { ...unavailable, now });
  assert.equal(failed.status, 503);
  assert.equal((await failed.json()).code, 'AI_CREDIT_RESERVATION_UNAVAILABLE');
});

test('returns null before the tenant user store is initialized', async () => {
  const h = harness({ users: null });
  assert.equal(await handleAiUsageRoute(request({ action: 'reserve', task: 'cv', generationId }), { ...h, now }), null);
});

test('requires explicit owner approval and a reference before releasing a reservation', async () => {
  const missingReference = harness();
  const invalid = await handleAiUsageRoute(request({
    action: 'release', task: 'cv', generationId, reason: 'Ollama failed',
  }), { ...missingReference, now });
  assert.equal(invalid.status, 400);
  assert.equal(missingReference.calls.length, 0);

  const recruiter = { ...user, isOwner: false, roleId: 'recruiter' };
  const nonOwner = harness({ actor: recruiter });
  const denied = await handleAiUsageRoute(request({
    action: 'release', task: 'cv', generationId,
    reason: 'Ollama failed', approvalReference: 'OWNER-REVIEW-2026-11-26',
  }), { ...nonOwner, now });
  assert.equal(denied.status, 403);
  assert.equal(nonOwner.calls.length, 0);
});

test('allows the reserving actor to settle without rereading mutable role or billing settings', async () => {
  const h = harness();
  h.stores.readStore = async (key) => {
    if (key === 'users') return [user];
    if (key === 'audit-events') return [];
    throw new Error('Mutable settings unavailable after generation');
  };
  const response = await handleAiUsageRoute(request({ action: 'settle', task: 'cv', generationId }), { ...h, now });
  assert.equal(response.status, 200);
  assert.equal(h.calls[0].input.actorId, user.id);
});


function reconciliationRequest() {
  return new Request('https://recruitos.test/api/ai/usage?view=reconciliation', {
    method: 'GET',
    headers: { Cookie: 'recruitos_session=' + token, Origin: 'https://recruitos.test' },
  });
}

test('owner reconciliation reports stale holds without mutating the ledger or releasing credits', async () => {
  const h = harness();
  let requestedLimit = 0;
  h.stores.readAiCreditLedgerComplete = async (limit) => {
    requestedLimit = limit;
    return [reservationEntry({ createdAt: '2026-11-24T00:00:00.000Z' })];
  };
  const response = await handleAiUsageRoute(reconciliationRequest(), {
    ...h,
    now: () => Date.parse('2026-11-25T01:00:00.000Z'),
  });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(requestedLimit, 10_000);
  assert.equal(body.report.reserved, 1);
  assert.equal(body.report.staleReservations.length, 1);
  assert.equal(body.report.staleReservations[0].generationId, generationId);
  assert.equal(body.report.staleReservations[0].task, 'cv');
  assert.equal(body.report.staleReservations[0].stale, true);
  assert.deepEqual(h.calls, []);
  assert.deepEqual(h.writes, []);
});

test('non-owner cannot read AI credit reconciliation and the ledger is not queried', async () => {
  const h = harness({ actor: { ...user, isOwner: false, roleId: 'viewer' } });
  let read = false;
  h.stores.readAiCreditLedgerComplete = async () => { read = true; return []; };
  const response = await handleAiUsageRoute(reconciliationRequest(), { ...h, now });
  assert.equal(response.status, 403);
  assert.equal(read, false);
});

test('reconciliation fails closed when the ledger adapter is missing or the bounded result may be truncated', async () => {
  const missing = harness();
  assert.equal((await handleAiUsageRoute(reconciliationRequest(), { ...missing, now })).status, 503);
  const fullPage = harness();
  fullPage.stores.readAiCreditLedgerComplete = async () => Array.from({ length: 10_001 }, () => reservationEntry());
  const response = await handleAiUsageRoute(reconciliationRequest(), { ...fullPage, now });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, 'AI_CREDIT_RECONCILIATION_INCOMPLETE');
});

test('reconciliation rejects corrupt ledger entries instead of returning a partial balance report', async () => {
  const h = harness();
  h.stores.readAiCreditLedgerComplete = async () => [{ ...reservationEntry(), creditsDelta: '-1' }];
  const response = await handleAiUsageRoute(reconciliationRequest(), { ...h, now });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, 'AI_CREDIT_RECONCILIATION_INVALID');
});
