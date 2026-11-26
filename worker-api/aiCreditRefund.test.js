import test from 'node:test';
import assert from 'node:assert/strict';
import { handleAiUsageRoute } from './aiUsageRoutes.js';
import { createTenantStoreRepository } from './tenantStore.js';
import { createAiCreditReservation, settleAiCreditReservation, refundAiCreditReservation } from '../server/aiCreditReservations.js';

const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
const generationId = 'f1c5e3d0-5b2a-4d4e-8f10-112233445566';
const sessionToken = 'refund-session';
const instant = Date.parse('2026-11-26T07:00:00.000Z');
const now = () => instant;
const owner = { id: 'owner-1', name: 'Workspace Owner', active: true, isOwner: true };

const mappedRefundEntry = (overrides = {}) => ({
  id: 'refund-1',
  type: 'refund',
  bucket: 'included',
  creditsDelta: 1,
  month: '2026-11',
  task: 'cv',
  idempotencyKey: 'ai-refund:' + generationId,
  referenceId: generationId,
  reason: 'Confirmed duplicate generation [approval-ref: FIN-REFUND-2026-11-26]',
  actorId: owner.id,
  createdAt: '2026-11-26T07:00:00.000Z',
  ...overrides,
});

const refundResult = (overrides = {}) => ({
  duplicate: false,
  status: 'refunded',
  entry: mappedRefundEntry(),
  ...overrides,
});

function routeGet(view, query = '') {
  return new Request('https://recruitos.test/api/ai/usage?view=' + encodeURIComponent(view) + query, {
    method: 'GET',
    headers: { Cookie: 'recruitos_session=' + sessionToken, Accept: 'application/json' },
  });
}

function routeRequest(body) {
  return new Request('https://recruitos.test/api/ai/usage', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: 'recruitos_session=' + sessionToken,
    },
    body: JSON.stringify(body),
  });
}

function routeHarness({ actor = owner, result = refundResult(), fail = false, ledger = [] } = {}) {
  const calls = [];
  const writes = [];
  let ledgerReads = 0;
  const stores = {
    async readStore(key) {
      if (key === 'users') return [actor];
      if (key === 'audit-events') return [];
      return [];
    },
    async writeStore(key, value) { writes.push({ key, value }); },
    async readAiCreditLedgerComplete(limit) { ledgerReads += 1; assert.equal(limit, 10_000); return ledger; },
    async refundAiCredit(input) {
      calls.push(input);
      if (fail) throw new Error('Supabase unavailable');
      return result;
    },
  };
  const sessions = {
    async get(token) {
      assert.equal(token, sessionToken);
      return { userId: actor.id, expiresAt: now() + 60_000 };
    },
    async revoke() {},
  };
  return { stores, sessions, calls, writes, get ledgerReads() { return ledgerReads; } };
}

test('owner refund calls the tenant store with an explicit reason and approval reference and audits the result', async () => {
  const h = routeHarness();
  const response = await handleAiUsageRoute(routeRequest({
    action: 'refund',
    task: 'cv',
    generationId,
    reason: 'Confirmed duplicate generation',
    approvalReference: 'FIN-REFUND-2026-11-26',
  }), { ...h, now });

  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.action, 'refund');
  assert.equal(body.status, 'refunded');
  assert.deepEqual(h.calls, [{
    task: 'cv',
    generationId,
    reason: 'Confirmed duplicate generation',
    approvalReference: 'FIN-REFUND-2026-11-26',
    actorId: owner.id,
  }]);
  const audit = h.writes.find((write) => write.key === 'audit-events')?.value?.[0];
  assert.equal(audit.action, 'refunded');
  assert.equal(audit.entityType, 'AI credit generation');
  assert.equal(audit.actorId, owner.id);
  assert.equal(audit.details.approvalReference, 'FIN-REFUND-2026-11-26');
  assert.equal(audit.changedFields.includes('approval_reference'), true);
});

test('non-owners cannot refund settled AI generations and no refund RPC is called', async () => {
  const actor = { ...owner, id: 'member-1', isOwner: false };
  const h = routeHarness({ actor });
  const response = await handleAiUsageRoute(routeRequest({
    action: 'refund', task: 'cv', generationId,
    reason: 'Approved correction', approvalReference: 'FIN-123',
  }), { ...h, now });

  assert.equal(response.status, 403);
  assert.equal((await response.json()).code, 'AI_CREDIT_REFUND_OWNER_REQUIRED');
  assert.equal(h.calls.length, 0);
  assert.equal(h.writes.length, 0);
});

test('refund requires a bounded reason and owner approval reference before calling the RPC', async () => {
  const h = routeHarness();
  const response = await handleAiUsageRoute(routeRequest({
    action: 'refund', task: 'cv', generationId, reason: 'ok', approvalReference: '',
  }), { ...h, now });

  assert.equal(response.status, 400);
  assert.equal((await response.json()).code, 'AI_CREDIT_REFUND_APPROVAL_REQUIRED');
  assert.equal(h.calls.length, 0);
});

test('an unconfirmed refund remains pending and does not write a success audit event', async () => {
  const h = routeHarness({ fail: true });
  const response = await handleAiUsageRoute(routeRequest({
    action: 'refund', task: 'cv', generationId,
    reason: 'Confirmed duplicate generation', approvalReference: 'FIN-REFUND-2026-11-26',
  }), { ...h, now });

  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, 'AI_CREDIT_REFUND_PENDING');
  assert.equal(h.calls.length, 1);
  assert.equal(h.writes.length, 0);
});

test('rejects malformed generation IDs before any refund operation', async () => {
  const h = routeHarness();
  const response = await handleAiUsageRoute(routeRequest({
    action: 'refund', task: 'cv', generationId: 'not-a-uuid',
    reason: 'Confirmed duplicate generation', approvalReference: 'FIN-123',
  }), { ...h, now });

  assert.equal(response.status, 400);
  assert.equal(h.calls.length, 0);
});

const config = {
  supabaseUrl: 'https://recruitos-test.supabase.co',
  serviceRoleKey: 'server-only-test-secret',
  tenantId,
};

const refundRow = (overrides = {}) => ({
  id: 'refund-row-1',
  tenant_id: tenantId,
  entry_type: 'refund',
  bucket: 'included',
  credits_delta: 1,
  month: '2026-11',
  task: 'cv',
  idempotency_key: 'ai-refund:' + generationId,
  reference_id: generationId,
  reason: 'Confirmed duplicate generation [approval-ref: FIN-REFUND-2026-11-26]',
  actor_id: owner.id,
  created_at: '2026-11-26T07:00:00.000Z',
  expires_at: '2026-12-01T00:00:00.000Z',
  ...overrides,
});

test('tenant refund adapter calls the service-role RPC and validates approval attribution', async () => {
  let captured;
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async (url, init) => {
      captured = { url: new URL(url), init };
      return Response.json({ duplicate: false, status: 'refunded', entry: refundRow() });
    },
  });

  const result = await repository.refundAiCredit({
    task: 'cv',
    generationId,
    reason: 'Confirmed duplicate generation',
    approvalReference: 'FIN-REFUND-2026-11-26',
    actorId: owner.id,
  });

  assert.equal(captured.url.pathname, '/rest/v1/rpc/recruitos_ai_credit_refund');
  assert.equal(captured.init.method, 'POST');
  assert.equal(captured.init.headers.Authorization, 'Bearer ' + config.serviceRoleKey);
  assert.deepEqual(JSON.parse(captured.init.body), {
    p_tenant_id: tenantId,
    p_generation_id: generationId,
    p_reason: 'Confirmed duplicate generation',
    p_approved_by: owner.id,
    p_approval_reference: 'FIN-REFUND-2026-11-26',
  });
  assert.equal(result.status, 'refunded');
  assert.equal(result.entry.type, 'refund');
  assert.equal(result.entry.creditsDelta, 1);
  assert.equal(result.entry.actorId, owner.id);
});

test('tenant refund adapter rejects invalid approval arguments before contacting Supabase', async () => {
  let called = false;
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => { called = true; return Response.json({}); },
  });
  const valid = {
    task: 'cv',
    generationId,
    reason: 'Confirmed duplicate generation',
    approvalReference: 'FIN-123',
    actorId: owner.id,
  };
  for (const patch of [
    { reason: 'ok' },
    { reason: 'x'.repeat(161) },
    { approvalReference: '' },
    { approvalReference: 'x'.repeat(81) },
    { actorId: '' },
    { generationId: 'not-a-uuid' },
  ]) {
    await assert.rejects(repository.refundAiCredit({ ...valid, ...patch }), /refund approval is invalid/);
  }
  assert.equal(called, false);
});

test('tenant refund adapter rejects a response with forged approval actor or reason', async () => {
  for (const patch of [
    { actor_id: 'another-user' },
    { reason: 'different reason [approval-ref: FIN-REFUND-2026-11-26]' },
    { tenant_id: '11111111-1111-4111-8111-111111111111' },
    { credits_delta: -1 },
  ]) {
    const repository = createTenantStoreRepository({
      ...config,
      fetchImpl: async () => Response.json({
        duplicate: false, status: 'refunded', entry: refundRow(patch),
      }),
    });
    await assert.rejects(repository.refundAiCredit({
      task: 'cv', generationId,
      reason: 'Confirmed duplicate generation',
      approvalReference: 'FIN-REFUND-2026-11-26',
      actorId: owner.id,
    }));
  }
});

function settledRefundHistoryLedger() {
  let sequence = 0;
  const idFactory = () => 'route-refund-history-' + (++sequence);
  let ledger = [];
  const settle = (id, task, timestamp) => {
    const at = new Date(timestamp);
    ledger = createAiCreditReservation({
      ledger, month: '2026-11', task, generationId: id, credits: 1,
      includedCredits: 20, priorUsageCredits: 0, enforcementEnabled: true,
      at, idFactory,
    }).ledger;
    ledger = settleAiCreditReservation({ ledger, generationId: id, at, idFactory }).ledger;
  };
  settle(generationId, 'cv', '2026-11-24T10:00:00.000Z');
  settle('a2c5e3d0-5b2a-4d4e-8f10-112233445566', 'jd', '2026-11-25T10:00:00.000Z');
  ledger = refundAiCreditReservation({
    ledger,
    generationId: 'a2c5e3d0-5b2a-4d4e-8f10-112233445566',
    reason: 'Approved duplicate generation correction',
    actorId: owner.id,
    at: new Date('2026-11-26T07:00:00.000Z'),
    idFactory,
  }).ledger;
  return ledger;
}

test('owner refund history returns settled and refunded metadata from the complete tenant ledger', async () => {
  const h = routeHarness({ ledger: settledRefundHistoryLedger() });
  const response = await handleAiUsageRoute(routeGet('refund-history'), { ...h, now });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.history.total, 2);
  assert.deepEqual(body.history.items.map((row) => [row.task, row.status]), [
    ['jd', 'refunded'],
    ['cv', 'settled'],
  ]);
  assert.equal('reason' in body.history.items[0], false);
  assert.equal('actorId' in body.history.items[0], false);
  assert.equal(h.ledgerReads, 1);
});

test('non-owners cannot read historical AI refunds and the ledger is not queried', async () => {
  const actor = { ...owner, id: 'member-1', isOwner: false };
  const h = routeHarness({ actor, ledger: settledRefundHistoryLedger() });
  const response = await handleAiUsageRoute(routeGet('refund-history'), { ...h, now });
  assert.equal(response.status, 403);
  assert.equal((await response.json()).code, 'AI_CREDIT_HISTORY_OWNER_REQUIRED');
  assert.equal(h.ledgerReads, 0);
});

test('refund history rejects unbounded pagination before reading the ledger', async () => {
  const h = routeHarness({ ledger: settledRefundHistoryLedger() });
  const response = await handleAiUsageRoute(routeGet('refund-history', '&limit=1000&offset=0'), { ...h, now });
  assert.equal(response.status, 400);
  assert.equal((await response.json()).code, 'AI_CREDIT_REFUND_HISTORY_PAGE_INVALID');
  assert.equal(h.ledgerReads, 0);
});
