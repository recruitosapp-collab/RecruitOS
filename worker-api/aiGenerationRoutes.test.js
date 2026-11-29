import test from 'node:test';
import assert from 'node:assert/strict';
import { handleAiGenerationRoute } from './aiGenerationRoutes.js';

const owner = {
  id: 'f1c5e3d0-5b2a-4d4e-8f10-112233445566',
  name: 'Owner', roleId: 'owner', isOwner: true, active: true,
};
const token = 'worker-session-token-abcdefghijklmnopqrstuvwxyz';
const generationId = '123e4567-e89b-42d3-a456-426614174000';
const candidateId = '223e4567-e89b-42d3-a456-426614174001';
const fixedNow = Date.parse('2026-11-27T10:00:00.000Z');

function request(body = {}, headers = {}, path = '/api/ai/generate', method = 'POST') {
  const payload = body && typeof body === 'object' && !Array.isArray(body) ? { ...body } : body;
  if (payload && ['cv', 'match', 'email'].includes(payload.task) && payload.subjectRefs === undefined) payload.subjectRefs = [candidateId];
  return new Request('https://recruitos.test' + path, {
    method,
    headers: {
      Cookie: 'recruitos_session=' + token,
      'Content-Type': 'application/json',
      ...(body !== undefined ? { 'Idempotency-Key': generationId } : {}),
      ...headers,
    },
    body: body !== undefined && method !== 'GET' ? JSON.stringify(payload) : undefined,
  });
}

function harness(overrides = {}) {
  const events = [];
  const actor = overrides.actor || owner;
  const roles = overrides.roles || [
    { id: 'owner', name: 'Agency Owner', modules: ['AI Assistant'], canEdit: true },
  ];
  const settings = overrides.settings || {
    billing: {
      planId: 'free',
      enforcementEnabled: true,
      aiUsageMonthly: { '2026-11': { creditsUsed: 2 } },
    },
  };
  const data = { users: overrides.users === undefined ? [actor] : overrides.users, roles, settings };
  const stores = {
    async readStore(key) {
      events.push('read:' + key);
      if (overrides.readStore) return overrides.readStore(key, data);
      return data[key] ?? null;
    },
  };
  const sessions = {
    async get(value) {
      events.push('session:get');
      assert.equal(value, token);
      return overrides.session === undefined
        ? { userId: actor.id, expiresAt: fixedNow + 60_000 }
        : overrides.session;
    },
    async revoke() { events.push('session:revoke'); },
  };
  const reservation = overrides.reservation || {
    allowed: true, duplicate: false, status: 'reserved',
    reservationId: 'a7f4c8d1-2e3b-4a5c-8d9e-0123456789ab',
    bucket: 'included',
  };
  const credits = {
    async reserve(input) { events.push('reserve'); events.push({ reservationInput: input }); return reservation; },
    async settle(input) {
      events.push('settle:' + input.outcome);
      if (overrides.settle) return overrides.settle(input);
      return input.outcome === 'success'
        ? { allowed: true, duplicate: false, status: 'committed', entry: { id: 'ledger-entry' } }
        : { allowed: true, duplicate: false, status: 'released', entry: null };
    },
  };
  const consent = {
    async authorizeAndAudit(input) {
      events.push('consent:authorize');
      events.push({ consentInput: input });
      if (overrides.consent) return overrides.consent(input);
      return { allowed: true, auditReference: 'opaque-audit-reference' };
    },
  };
  const entitlements = {
    async getAiCreditSnapshot(input) {
      events.push('entitlements:read');
      events.push({ entitlementInput: input });
      if (overrides.entitlements) return overrides.entitlements(input);
      return {
        source: 'durable', snapshotId: '323e4567-e89b-42d3-a456-426614174000',
        planId: 'free', planVersion: '2026-11-free-v1',
        includedCredits: 50, priorUsageCredits: 2, enforcementEnabled: true,
      };
    },
  };
  const provider = {
    ready: overrides.providerReady === undefined ? true : overrides.providerReady,
    model: 'gemini-test-model',
    async generate(input) {
      events.push('provider:generate');
      if (overrides.generate) return overrides.generate(input);
      return { text: 'Reviewable AI draft.', provider: 'gemini', model: 'gemini-test-model' };
    },
  };
  return { events, data, stores, sessions, credits, consent, entitlements, provider, now: () => fixedNow };
}

test('unmatched paths are not handled by the AI route module', async () => {
  const h = harness();
  assert.equal(await handleAiGenerationRoute(request({}, {}, '/api/ai/models'), h), null);
});

test('AI generation requires POST and same-origin requests', async () => {
  const h = harness();
  assert.equal((await handleAiGenerationRoute(request(undefined, {}, '/api/ai/generate', 'GET'), h)).status, 405);
  assert.equal((await handleAiGenerationRoute(request({}, { Origin: 'https://attacker.example' }), h)).status, 403);
});

test('AI generation requires a valid session and active user', async () => {
  const h = harness({ session: null });
  const response = await handleAiGenerationRoute(request({ task: 'cv', prompt: 'Resume.' }), h);
  assert.equal(response.status, 401);
  assert.equal(h.events.includes('reserve'), false);
});

test('missing Worker auth store fails closed and never requests legacy fallback', async () => {
  const h = harness({ users: null });
  const response = await handleAiGenerationRoute(request({ task: 'cv', prompt: 'Resume.' }), h);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, 'AI_AUTH_STORE_UNAVAILABLE');
  assert.equal(h.events.includes('reserve'), false);
});

test('AI generation requires an editable AI Assistant role', async () => {
  const recruiter = { ...owner, isOwner: false, roleId: 'recruiter' };
  const denied = harness({ actor: recruiter, roles: [{ id: 'recruiter', modules: ['Candidates'], canEdit: true }] });
  assert.equal((await handleAiGenerationRoute(request({ task: 'cv', prompt: 'Resume.' }), denied)).status, 403);
  const viewer = harness({ actor: recruiter, roles: [{ id: 'recruiter', modules: ['AI Assistant'], canEdit: false }] });
  assert.equal((await handleAiGenerationRoute(request({ task: 'cv', prompt: 'Resume.' }), viewer)).status, 403);
});

test('Super Admin with editable AI Assistant permission can generate', async () => {
  const admin = { ...owner, isOwner: false, roleId: 'super-admin' };
  const h = harness({ actor: admin, roles: [{ id: 'super-admin', modules: ['AI Assistant'], canEdit: true }] });
  const response = await handleAiGenerationRoute(request({ task: 'jd', prompt: 'Role brief.' }), { ...h, now: () => fixedNow });
  assert.equal(response.status, 200);
});

test('successful generation reserves before Gemini and commits before returning content', async () => {
  const h = harness();
  const response = await handleAiGenerationRoute(request({
    task: 'cv', prompt: 'Resume text.', tenantId: 'attacker-tenant',
    includedCredits: 999999, enforcementEnabled: false, model: 'attacker-model',
  }), { ...h, now: () => fixedNow });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.content, 'Reviewable AI draft.');
  assert.equal(body.model, 'gemini-test-model');
  assert.equal(body.aiCredit.charged, 1);
  assert.deepEqual(body.review, { required: true, consequentialActionsTaken: false });
  assert.deepEqual(h.events.filter((item) => typeof item === 'string' && ['consent:authorize', 'reserve', 'provider:generate', 'settle:success'].includes(item)), [
    'reserve', 'consent:authorize', 'provider:generate', 'settle:success',
  ]);
  const entitlementRead = h.events.find((item) => item?.entitlementInput)?.entitlementInput;
  assert.equal(entitlementRead.actorId, owner.id);
  assert.equal(entitlementRead.generationId, generationId);
  assert.equal(entitlementRead.month, '2026-11');
  assert.equal('prompt' in entitlementRead, false);
  assert.equal(h.events.includes('read:settings'), false);
  const reserve = h.events.find((item) => item?.reservationInput)?.reservationInput;
  assert.equal(reserve.includedCredits, 50);
  assert.equal(reserve.priorUsageCredits, 2);
  assert.equal(reserve.enforcementEnabled, true);
  assert.equal(reserve.actorId, owner.id);
  assert.equal(reserve.generationId, generationId);
});

test('duplicate generation is rejected before the provider is invoked', async () => {
  const h = harness({ reservation: { allowed: false, duplicate: true, status: 'committed', reason: 'already used' } });
  const response = await handleAiGenerationRoute(request({ task: 'jd', prompt: 'Brief.' }), { ...h, now: () => fixedNow });
  assert.equal(response.status, 409);
  assert.equal((await response.json()).code, 'AI_GENERATION_DUPLICATE');
  assert.equal(h.events.includes('provider:generate'), false);
});

test('credit exhaustion is rejected before the provider is invoked', async () => {
  const h = harness({ reservation: { allowed: false, duplicate: false, reason: 'AI credits exhausted', check: { limit: 50, used: 50, remaining: 0 } } });
  const response = await handleAiGenerationRoute(request({ task: 'jd', prompt: 'Brief.' }), { ...h, now: () => fixedNow });
  assert.equal(response.status, 429);
  assert.equal(h.events.includes('provider:generate'), false);
});

test('provider failure releases the durable reservation and returns no draft', async () => {
  const h = harness({ generate: async () => { throw new Error('provider detail must not leak'); } });
  const response = await handleAiGenerationRoute(request({ task: 'email', prompt: 'Draft.' }), { ...h, now: () => fixedNow });
  assert.equal(response.status, 502);
  assert.equal((await response.json()).creditReservation, 'released');
  assert.deepEqual(h.events.filter((item) => typeof item === 'string' && ['reserve', 'provider:generate', 'settle:failure'].includes(item)), [
    'reserve', 'provider:generate', 'settle:failure',
  ]);
});

test('failed reservation release returns 503 and never claims credits were released', async () => {
  const h = harness({
    generate: async () => { throw new Error('provider failed'); },
    settle: async () => { throw new Error('database unavailable'); },
  });
  const response = await handleAiGenerationRoute(request({ task: 'email', prompt: 'Draft.' }), { ...h, now: () => fixedNow });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, 'AI_RESERVATION_RELEASE_PENDING');
});

test('successful provider output is never returned before durable settlement', async () => {
  const h = harness({ settle: async () => { throw new Error('database unavailable'); } });
  const response = await handleAiGenerationRoute(request({ task: 'match', prompt: 'Evidence.' }), { ...h, now: () => fixedNow });
  assert.equal(response.status, 503);
  const body = await response.json();
  assert.equal(body.content, undefined);
  assert.equal(body.code, 'AI_CREDIT_SETTLEMENT_PENDING');
});

test('missing Gemini secret blocks before reservation', async () => {
  const h = harness({ providerReady: false });
  const response = await handleAiGenerationRoute(request({ task: 'jd', prompt: 'Brief.' }), { ...h, now: () => fixedNow });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, 'GEMINI_SECRET_MISSING');
  assert.equal(h.events.includes('reserve'), false);
});

test('invalid idempotency keys and mismatched header/body keys are rejected', async () => {
  const h = harness();
  assert.equal((await handleAiGenerationRoute(request({ task: 'cv', prompt: 'Resume.', idempotencyKey: 'bad' }), { ...h, now: () => fixedNow })).status, 400);
  assert.equal((await handleAiGenerationRoute(request({ task: 'cv', prompt: 'Resume.', idempotencyKey: '123e4567-e89b-42d3-a456-426614174001' }), { ...h, now: () => fixedNow })).status, 400);
  assert.equal(h.events.includes('reserve'), false);
});

test('unsupported task, empty prompt and oversized prompt are rejected', async () => {
  const h = harness();
  assert.equal((await handleAiGenerationRoute(request({ task: 'delete', prompt: 'x' }), { ...h, now: () => fixedNow })).status, 400);
  assert.equal((await handleAiGenerationRoute(request({ task: 'cv', prompt: ' ' }), { ...h, now: () => fixedNow })).status, 400);
  assert.equal((await handleAiGenerationRoute(request({ task: 'cv', prompt: 'x'.repeat(250_001) }), { ...h, now: () => fixedNow })).status, 400);
  assert.equal(h.events.includes('reserve'), false);
});

test('non-durable or unversioned entitlement snapshots fail closed before reservation', async () => {
  const h = harness({ entitlements: async () => ({
    source: 'json-settings', snapshotId: 'snapshot', planId: 'free',
    planVersion: '', includedCredits: 50, priorUsageCredits: 2, enforcementEnabled: true,
  }) });
  const response = await handleAiGenerationRoute(request({ task: 'cv', prompt: 'Resume.' }), h);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, 'AI_ENTITLEMENT_SNAPSHOT_UNAVAILABLE');
  assert.equal(h.events.includes('reserve'), false);
});

test('invalid provider output releases the reservation instead of charging it', async () => {
  const h = harness({ generate: async () => ({ text: '   ', provider: 'gemini' }) });
  const response = await handleAiGenerationRoute(request({ task: 'cv', prompt: 'Resume.' }), { ...h, now: () => fixedNow });
  assert.equal(response.status, 502);
  assert.equal((await response.json()).creditReservation, 'released');
});

test('provider timeout releases the reservation and returns a timeout response', async () => {
  const h = harness({ generate: async () => { const error = new Error('timeout'); error.name = 'TimeoutError'; throw error; } });
  const response = await handleAiGenerationRoute(request({ task: 'cv', prompt: 'Resume.' }), h);
  assert.equal(response.status, 504);
  assert.equal((await response.json()).creditReservation, 'released');
  assert.ok(h.events.includes('settle:failure'));
});

test('an expired reservation after provider failure is terminal and not reported as pending', async () => {
  const h = harness({
    generate: async () => { throw new Error('provider failed'); },
    settle: async () => ({ allowed: false, duplicate: false, status: 'expired', reason: 'lease expired' }),
  });
  const response = await handleAiGenerationRoute(request({ task: 'cv', prompt: 'Resume.' }), h);
  assert.equal(response.status, 502);
  assert.equal((await response.json()).creditReservation, 'expired');
});

test('missing durable consent verifier blocks before reservation or Gemini', async () => {
  const h = harness();
  delete h.consent;
  const response = await handleAiGenerationRoute(request({ task: 'cv', prompt: 'Resume.' }), h);
  assert.equal(response.status, 503);
  assert.equal(h.events.includes('reserve'), false);
  assert.equal(h.events.includes('provider:generate'), false);
});

test('candidate-related tasks require opaque subject references', async () => {
  const h = harness();
  const response = await handleAiGenerationRoute(request({ task: 'cv', prompt: 'Resume.', subjectRefs: [] }), h);
  assert.equal(response.status, 400);
  assert.equal(h.events.includes('reserve'), false);
});

test('invalid or duplicate subject references are rejected', async () => {
  const h = harness();
  const response = await handleAiGenerationRoute(request({ task: 'match', prompt: 'Evidence.', subjectRefs: [candidateId, candidateId] }), h);
  assert.equal(response.status, 400);
  assert.equal(h.events.includes('reserve'), false);
});

test('consent is verified and audited before Gemini receives candidate content', async () => {
  const h = harness();
  const response = await handleAiGenerationRoute(request({ task: 'cv', prompt: 'Resume.' }), h);
  assert.equal(response.status, 200);
  const consent = h.events.find((item) => item?.consentInput)?.consentInput;
  assert.equal(consent.provider, 'gemini');
  assert.equal(consent.purpose, 'external_ai_processing');
  assert.deepEqual(consent.subjectRefs, [candidateId]);
  assert.equal('prompt' in consent, false);
  assert.equal('content' in consent, false);
});

test('missing or withdrawn processing consent releases the reservation and blocks Gemini', async () => {
  const h = harness({ consent: async () => ({ allowed: false }) });
  const response = await handleAiGenerationRoute(request({ task: 'cv', prompt: 'Resume.' }), h);
  assert.equal(response.status, 403);
  assert.equal((await response.json()).code, 'AI_PROCESSING_CONSENT_REQUIRED');
  assert.equal(h.events.includes('settle:failure'), true);
  assert.equal(h.events.includes('provider:generate'), false);
});

test('consent audit RPC failure releases the reservation and fails closed', async () => {
  const h = harness({ consent: async () => { throw new Error('database unavailable'); } });
  const response = await handleAiGenerationRoute(request({ task: 'cv', prompt: 'Resume.' }), h);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, 'AI_CONSENT_AUDIT_UNAVAILABLE');
  assert.equal(h.events.includes('provider:generate'), false);
});

test('missing durable entitlement snapshot adapter blocks before reservation', async () => {
  const h = harness();
  delete h.entitlements;
  const response = await handleAiGenerationRoute(request({ task: 'jd', prompt: 'Role brief.' }), h);
  assert.equal(response.status, 503);
  assert.equal(h.events.includes('reserve'), false);
});

test('durable entitlement snapshot failure blocks before reservation', async () => {
  const h = harness({ entitlements: async () => { throw new Error('snapshot RPC unavailable'); } });
  const response = await handleAiGenerationRoute(request({ task: 'jd', prompt: 'Role brief.' }), h);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, 'AI_ENTITLEMENT_SNAPSHOT_UNAVAILABLE');
  assert.equal(h.events.includes('reserve'), false);
});



function rawAiRequest(body, extraHeaders = {}) {
  const headers = new Headers({
    Cookie: 'recruitos_session=' + token,
    'Content-Type': 'application/json',
    'Idempotency-Key': generationId,
    ...extraHeaders,
  });
  return {
    url: 'https://recruitos.test/api/ai/generate',
    method: 'POST',
    headers,
    body,
  };
}

test('AI generation rejects oversized declared Content-Length before reading or reserving credits', async () => {
  const h = harness();
  let reads = 0;
  let cancelled = false;
  const requestLike = rawAiRequest({
    getReader() { reads += 1; throw new Error('must not read'); },
    cancel: async () => { cancelled = true; },
  }, { 'Content-Length': '300001' });
  const response = await handleAiGenerationRoute(requestLike, h);
  assert.equal(response.status, 413);
  assert.equal(reads, 0);
  assert.equal(cancelled, true);
  assert.equal(h.events.includes('reserve'), false);
});

test('AI generation cancels streamed bodies that exceed 300 KiB before credit reservation', async () => {
  const h = harness();
  let cancelled = false;
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(200_000));
      controller.enqueue(new Uint8Array(100_001));
    },
    cancel() { cancelled = true; },
  });
  const response = await handleAiGenerationRoute(rawAiRequest(stream), h);
  assert.equal(response.status, 413);
  assert.equal(cancelled, true);
  assert.equal(h.events.includes('reserve'), false);
});

test('AI generation rejects invalid UTF-8 before credit reservation', async () => {
  const h = harness();
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array([0xff, 0xfe]));
      controller.close();
    },
  });
  const response = await handleAiGenerationRoute(rawAiRequest(stream), h);
  assert.equal(response.status, 400);
  assert.equal(h.events.includes('reserve'), false);
});
