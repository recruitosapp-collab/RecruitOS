import test from 'node:test';
import assert from 'node:assert/strict';
import { handleAiGenerationRoute } from './aiGenerationRoutes.js';

const ownerId = 'f1c5e3d0-5b2a-4d4e-8f10-112233445566';
const token = 'worker-session-token-abcdefghijklmnopqrstuvwxyz';
const generationId = '123e4567-e89b-42d3-a456-426614174000';
const auditId = '223e4567-e89b-42d3-a456-426614174001';
const snapshotId = '323e4567-e89b-42d3-a456-426614174000';
const fixedNow = Date.parse('2026-11-29T08:00:00.000Z');
const generatePath = '/api/ai/gemini/generate';
const consentPath = '/api/ai/gemini/consent';

function request(body = {}, headers = {}, path = generatePath, method = 'POST') {
  return new Request('https://recruitos.test' + path, {
    method,
    headers: {
      Cookie: 'recruitos_session=' + token,
      ...(method === 'GET' ? {} : { Origin: 'https://recruitos.test', 'Content-Type': 'application/json' }),
      ...(method === 'POST' ? { 'Idempotency-Key': generationId } : {}),
      ...headers,
    },
    body: body !== undefined && method !== 'GET' ? JSON.stringify(body) : undefined,
  });
}

function harness(overrides = {}) {
  const events = [];
  const actor = overrides.actor || {
    id: ownerId, name: 'Owner', roleId: 'owner', isOwner: true, active: true,
  };
  const roles = overrides.roles || [
    { id: 'owner', name: 'Agency Owner', modules: ['AI Assistant'], canEdit: true },
  ];
  const data = {
    users: overrides.users === undefined ? [actor] : overrides.users,
    roles,
    workspace: overrides.workspace === undefined ? { requirements: [{ id: 'req-1', role: 'Senior Recruiter', skills: 'ATS, sourcing', experience: '5-8 years', location: 'Delhi', description: 'Build recruitment workflows.' }] } : overrides.workspace,
  };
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
    async assertOwner(input) {
      if (overrides.assertOwner) return overrides.assertOwner(input);
      return { allowed: true };
    },
    async reserve(input) {
      events.push('reserve');
      events.push({ reservationInput: input });
      return reservation;
    },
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
      return { allowed: true, auditReference: auditId };
    },
    async readConsent(input) {
      events.push('consent:read');
      events.push({ consentReadInput: input });
      if (overrides.readConsent) return overrides.readConsent(input);
      return { status: 'missing', consentVersion: null, grantedAt: null, withdrawnAt: null, updatedAt: null };
    },
    async setConsent(input) {
      events.push('consent:set');
      events.push({ consentSetInput: input });
      if (overrides.setConsent) return overrides.setConsent(input);
      return { status: input.action === 'grant' ? 'granted' : 'withdrawn', duplicate: false, auditReference: auditId };
    },
  };
  const entitlements = {
    async getAiCreditSnapshot(input) {
      events.push('entitlements:read');
      events.push({ entitlementInput: input });
      if (overrides.entitlements) return overrides.entitlements(input);
      return {
        source: 'durable', snapshotId, planId: 'free', planVersion: 'free:1',
        includedCredits: 50, priorUsageCredits: 2, enforcementEnabled: true,
      };
    },
  };
  const provider = {
    ready: overrides.providerReady === undefined ? true : overrides.providerReady,
    model: 'gemini-test-model',
    async generate(input) {
      events.push('provider:generate');
      events.push({ providerInput: input });
      if (overrides.generate) return overrides.generate(input);
      return { text: 'Reviewable AI draft.', provider: 'gemini', model: 'gemini-test-model' };
    },
  };
  return { events, data, stores, sessions, credits, consent, entitlements, provider, now: () => fixedNow };
}

const jdInput = (overrides = {}) => ({ task: 'jd', requirementId: 'req-1', idempotencyKey: generationId, ...overrides });

test('local Ollama compatibility routes authenticate and fail closed without invoking a provider or reserving credits', async () => {
  const h = harness();
  const models = await handleAiGenerationRoute(request(undefined, {}, '/api/ai/models', 'GET'), h);
  assert.equal(models.status, 503);
  assert.equal((await models.json()).code, 'LOCAL_AI_PROVIDER_UNAVAILABLE');

  const generate = await handleAiGenerationRoute(request({ model: 'llama3', task: 'match', prompt: 'synthetic prompt' }, {}, '/api/ai/generate'), h);
  assert.equal(generate.status, 503);
  assert.equal((await generate.json()).code, 'LOCAL_AI_PROVIDER_UNAVAILABLE');
  assert.equal(h.events.includes('reserve'), false);
  assert.equal(h.events.includes('provider:generate'), false);
});

test('local Ollama compatibility routes still require an active session and AI permission', async () => {
  const signedOut = harness({ session: null });
  const response = await handleAiGenerationRoute(request(undefined, {}, '/api/ai/models', 'GET'), signedOut);
  assert.equal(response.status, 401);

  const member = { id: ownerId, isOwner: false, roleId: 'viewer', active: true };
  const denied = harness({ actor: member, roles: [{ id: 'viewer', modules: ['Candidates'], canEdit: false }] });
  const deniedResponse = await handleAiGenerationRoute(request(undefined, {}, '/api/ai/models', 'GET'), denied);
  assert.equal(deniedResponse.status, 403);
});

test('unknown durable sessions are rejected before reading tenant user or role stores', async () => {
  const h = harness({ session: null });
  const response = await handleAiGenerationRoute(request({ task: 'jd', requirementId: 'req-1' }), h);
  assert.equal(response.status, 401);
  assert.deepEqual(h.events, ['session:get']);
});

test('Gemini generation requires POST and same-origin requests', async () => {
  const h = harness();
  assert.equal((await handleAiGenerationRoute(request(undefined, {}, generatePath, 'GET'), h)).status, 405);
  assert.equal((await handleAiGenerationRoute(request(jdInput(), { Origin: 'https://attacker.example' }), h)).status, 403);
});

test('Gemini generation requires a valid session and active user', async () => {
  const h = harness({ session: null });
  const response = await handleAiGenerationRoute(request(jdInput()), h);
  assert.equal(response.status, 401);
  assert.equal(h.events.includes('reserve'), false);
});

test('missing Worker auth store fails closed and never requests legacy fallback', async () => {
  const h = harness({ users: null });
  const response = await handleAiGenerationRoute(request(jdInput()), h);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, 'AI_AUTH_STORE_UNAVAILABLE');
  assert.equal(h.events.includes('reserve'), false);
});

test('Gemini generation requires an editable AI Assistant role', async () => {
  const recruiter = { id: ownerId, isOwner: false, roleId: 'recruiter', active: true };
  const denied = harness({ actor: recruiter, roles: [{ id: 'recruiter', modules: ['Candidates'], canEdit: true }] });
  assert.equal((await handleAiGenerationRoute(request(jdInput()), denied)).status, 403);
  const viewer = harness({ actor: recruiter, roles: [{ id: 'recruiter', modules: ['AI Assistant'], canEdit: false }] });
  assert.equal((await handleAiGenerationRoute(request(jdInput()), viewer)).status, 403);
});

test('Gemini requirement generation also requires Requirements module access', async () => {
  const member = { id: ownerId, isOwner: false, roleId: 'ai-only', active: true };
  const h = harness({ actor: member, roles: [{ id: 'ai-only', modules: ['AI Assistant'], canEdit: true }] });
  const response = await handleAiGenerationRoute(request(jdInput()), h);
  assert.equal(response.status, 403);
  assert.equal((await response.json()).code, 'GEMINI_REQUIREMENT_PERMISSION_REQUIRED');
  assert.equal(h.events.includes('read:workspace'), false);
  assert.equal(h.events.includes('reserve'), false);
});

test('workspace owner can read tenant consent even when Gemini provider secret is absent', async () => {
  const h = harness({
    providerReady: false,
    readConsent: async () => ({ status: 'granted', consentVersion: 'recruitos-external-ai-v1' }),
  });
  const response = await handleAiGenerationRoute(request(undefined, {}, consentPath, 'GET'), h);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).consent.status, 'granted');
  assert.equal(h.events.includes('provider:generate'), false);
  assert.equal(h.events.includes('reserve'), false);
});

test('non-owner AI users cannot read or mutate tenant external-AI consent', async () => {
  const member = { id: ownerId, isOwner: false, roleId: 'recruiter', active: true };
  const h = harness({ actor: member, roles: [{ id: 'recruiter', modules: ['AI Assistant'], canEdit: true }] });
  const read = await handleAiGenerationRoute(request(undefined, {}, consentPath, 'GET'), h);
  const write = await handleAiGenerationRoute(request({
    scope: 'tenant', action: 'grant', consentVersion: 'recruitos-external-ai-v1',
    evidenceRef: 'workspace-owner-ack:123e4567-e89b-42d3-a456-426614174000',
    idempotencyKey: generationId,
  }, {}, consentPath), h);
  assert.equal(read.status, 403);
  assert.equal(write.status, 403);
  assert.equal(h.events.includes('consent:set'), false);
});

test('a stale string owner snapshot cannot bypass the active database owner check', async () => {
  const staleOwner = { id: ownerId, name: 'Owner', roleId: 'owner', isOwner: 'true', active: true };
  const h = harness({
    actor: staleOwner,
    assertOwner: async () => { throw Object.assign(new Error('owner role changed'), { status: 403 }); },
  });
  const response = await handleAiGenerationRoute(request(jdInput()), h);
  assert.equal(response.status, 403);
  assert.equal(h.events.includes('reserve'), false);
  assert.equal(h.events.includes('consent:authorize'), false);
});
test('owner AI generation fails closed when the current owner assertion is unavailable', async () => {
  const h = harness();
  delete h.credits.assertOwner;
  const response = await handleAiGenerationRoute(request(jdInput()), h);
  assert.equal(response.status, 503);
  assert.equal(h.events.includes('reserve'), false);
});
test('owner consent mutation is tenant-scoped and derives the actor from the session', async () => {
  const h = harness();
  const response = await handleAiGenerationRoute(request({
    scope: 'tenant', action: 'grant', consentVersion: 'recruitos-external-ai-v1',
    evidenceRef: 'workspace-owner-ack:123e4567-e89b-42d3-a456-426614174000',
    idempotencyKey: generationId, actorId: 'attacker',
  }, {}, consentPath), h);
  assert.equal(response.status, 200);
  const call = h.events.find((item) => item?.consentSetInput)?.consentSetInput;
  assert.equal(call.actorId, ownerId);
  assert.equal(call.action, 'grant');
  assert.equal('tenantId' in call, false);
  assert.equal(h.events.includes('reserve'), false);
});

test('tenant consent mutation rejects candidate scope, stale versions and invalid idempotency metadata', async () => {
  const h = harness();
  const invalidScope = await handleAiGenerationRoute(request({
    scope: 'candidate', subjectRef: snapshotId, action: 'grant',
    consentVersion: 'v1', evidenceRef: 'owner-ack:123',
    idempotencyKey: generationId,
  }, {}, consentPath), h);
  const invalidKey = await handleAiGenerationRoute(request({
    scope: 'tenant', action: 'grant', consentVersion: 'recruitos-external-ai-v1',
    evidenceRef: 'owner-ack:123', idempotencyKey: 'not-a-uuid',
  }, {}, consentPath), h);
  const invalidVersion = await handleAiGenerationRoute(request({
    scope: 'tenant', action: 'grant', consentVersion: 'old-version',
    evidenceRef: 'owner-ack:123', idempotencyKey: generationId,
  }, {}, consentPath), h);
  assert.equal(invalidScope.status, 400);
  assert.equal(invalidKey.status, 400);
  assert.equal(invalidVersion.status, 400);
  assert.equal(h.events.includes('consent:set'), false);
});

test('successful structured JD generation reserves, audits, calls Gemini and settles before returning content', async () => {
  const h = harness();
  const response = await handleAiGenerationRoute(request(jdInput({ tenantId: 'attacker-tenant' })), { ...h, now: () => fixedNow });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.content, 'Reviewable AI draft.');
  assert.equal(body.model, 'gemini-test-model');
  assert.equal(body.aiCredit.charged, 1);
  const consent = h.events.find((item) => item?.consentInput)?.consentInput;
  assert.equal(consent.task, 'jd');
  assert.equal(consent.provider, 'gemini');
  assert.equal(consent.purpose, 'external_ai_processing');
  assert.deepEqual(consent.subjectRefs, []);
  const providerInput = h.events.find((item) => item?.providerInput)?.providerInput;
  assert.match(providerInput.prompt, /JOB TITLE\nSenior Recruiter/);
  assert.match(providerInput.prompt, /SKILLS\nATS, sourcing/);
  assert.match(providerInput.prompt, /EXISTING REQUIREMENT DESCRIPTION\nBuild recruitment workflows/);
  assert.equal(h.events.filter((item) => typeof item === 'string' && ['reserve', 'consent:authorize', 'provider:generate', 'settle:success'].includes(item)).join(','), 'reserve,consent:authorize,provider:generate,settle:success');
});

test('candidate matching, CV parsing and recruitment email prompts remain disabled for Gemini', async () => {
  const h = harness();
  for (const task of ['match', 'cv', 'email']) {
    const response = await handleAiGenerationRoute(request({ task, prompt: 'Candidate personal data.', subjectRefs: [snapshotId] }), h);
    assert.equal(response.status, 409);
    assert.equal((await response.json()).code, 'GEMINI_CANDIDATE_TASKS_DISABLED');
  }
  assert.equal(h.events.includes('reserve'), false);
  assert.equal(h.events.includes('provider:generate'), false);
});

test('Gemini rejects free-form prompts and candidate references even for JD tasks', async () => {
  const h = harness();
  const response = await handleAiGenerationRoute(request(jdInput({ prompt: 'Paste any candidate CV here.', subjectRefs: [snapshotId] })), h);
  assert.equal(response.status, 400);
  assert.equal((await response.json()).code, 'GEMINI_RECORD_BOUND_INPUT_REQUIRED');
  assert.equal(h.events.includes('reserve'), false);
});

test('unsupported Gemini tasks and unavailable tenant workspace data fail closed', async () => {
  const unsupported = harness();
  const badTask = await handleAiGenerationRoute(request({ task: 'delete', requirementId: 'req-1', idempotencyKey: generationId }), unsupported);
  assert.equal(badTask.status, 400);
  assert.equal((await badTask.json()).code, 'GEMINI_TASK_UNSUPPORTED');
  assert.equal(unsupported.events.includes('reserve'), false);

  const unavailable = harness({ workspace: null });
  const missingWorkspace = await handleAiGenerationRoute(request(jdInput()), unavailable);
  assert.equal(missingWorkspace.status, 503);
  assert.equal((await missingWorkspace.json()).code, 'GEMINI_REQUIREMENTS_UNAVAILABLE');
  assert.equal(unavailable.events.includes('reserve'), false);
});

test('Gemini rejects personal contact data in the tenant-owned requirement record', async () => {
  const h = harness({ workspace: { requirements: [{ id: 'req-1', role: 'Senior Recruiter', skills: 'Contact candidate at candidate@example.test' }] } });
  const response = await handleAiGenerationRoute(request(jdInput()), h);
  assert.equal(response.status, 400);
  assert.equal(h.events.includes('reserve'), false);
});

test('Gemini resolves requirement IDs only inside the authenticated tenant workspace', async () => {
  const h = harness();
  const response = await handleAiGenerationRoute(request(jdInput({ requirementId: 'other-tenant-requirement' })), h);
  assert.equal(response.status, 404);
  assert.equal(h.events.includes('reserve'), false);
});

test('duplicate generation is rejected before the provider is invoked', async () => {
  const h = harness({ reservation: { allowed: false, duplicate: true, status: 'reserved' } });
  const response = await handleAiGenerationRoute(request(jdInput()), { ...h, now: () => fixedNow });
  assert.equal(response.status, 409);
  assert.equal((await response.json()).code, 'AI_GENERATION_DUPLICATE');
  assert.equal(h.events.includes('provider:generate'), false);
});

test('credit exhaustion is rejected before the provider is invoked', async () => {
  const h = harness({ reservation: { allowed: false, duplicate: false, reason: 'AI credits exhausted' } });
  const response = await handleAiGenerationRoute(request(jdInput()), { ...h, now: () => fixedNow });
  assert.equal(response.status, 429);
  assert.equal((await response.json()).code, 'AI_CREDITS_EXHAUSTED');
  assert.equal(h.events.includes('provider:generate'), false);
});

test('missing Gemini secret blocks before entitlement lookup or reservation', async () => {
  const h = harness({ providerReady: false });
  const response = await handleAiGenerationRoute(request(jdInput()), { ...h, now: () => fixedNow });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, 'GEMINI_SECRET_MISSING');
  assert.equal(h.events.includes('reserve'), false);
});

test('invalid idempotency keys and mismatched header/body keys are rejected', async () => {
  const h = harness();
  assert.equal((await handleAiGenerationRoute(request(jdInput({ idempotencyKey: 'bad' }), { 'Idempotency-Key': 'bad' }), { ...h, now: () => fixedNow })).status, 400);
  assert.equal((await handleAiGenerationRoute(request(jdInput({ idempotencyKey: '123e4567-e89b-42d3-a456-426614174001' })), { ...h, now: () => fixedNow })).status, 400);
  assert.equal(h.events.includes('reserve'), false);
});

test('invalid entitlement snapshots fail closed before reservation', async () => {
  const h = harness({ entitlements: async () => ({ source: 'legacy', snapshotId: 'bad' }) });
  const response = await handleAiGenerationRoute(request(jdInput()), h);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, 'AI_ENTITLEMENT_SNAPSHOT_UNAVAILABLE');
  assert.equal(h.events.includes('reserve'), false);
});

test('invalid provider output releases the reservation instead of charging it', async () => {
  const h = harness({ generate: async () => ({ text: '   ', provider: 'gemini' }) });
  const response = await handleAiGenerationRoute(request(jdInput()), { ...h, now: () => fixedNow });
  assert.equal(response.status, 502);
  assert.equal((await response.json()).creditReservation, 'released');
  assert.ok(h.events.includes('settle:failure'));
});

test('provider timeout releases the durable reservation and returns a timeout response', async () => {
  const h = harness({ generate: async () => { const error = new Error('timeout'); error.name = 'TimeoutError'; throw error; } });
  const response = await handleAiGenerationRoute(request(jdInput()), h);
  assert.equal(response.status, 504);
  assert.equal((await response.json()).creditReservation, 'released');
  assert.ok(h.events.includes('settle:failure'));
});

test('failed reservation release returns 503 and never claims credits were released', async () => {
  const h = harness({
    generate: async () => { throw new Error('provider failed'); },
    settle: async () => { throw new Error('database unavailable'); },
  });
  const response = await handleAiGenerationRoute(request(jdInput()), h);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, 'AI_RESERVATION_RELEASE_PENDING');
});

test('successful provider output is never returned before durable settlement', async () => {
  const h = harness({ settle: async () => { throw new Error('database unavailable'); } });
  const response = await handleAiGenerationRoute(request(jdInput()), h);
  assert.equal(response.status, 503);
  const body = await response.json();
  assert.equal(body.code, 'AI_CREDIT_SETTLEMENT_PENDING');
  assert.equal('content' in body, false);
});

test('missing or withdrawn processing consent releases the reservation and blocks Gemini', async () => {
  const h = harness({ consent: async () => ({ allowed: false }) });
  const response = await handleAiGenerationRoute(request(jdInput()), h);
  assert.equal(response.status, 403);
  assert.equal((await response.json()).code, 'AI_PROCESSING_CONSENT_REQUIRED');
  assert.equal(h.events.includes('settle:failure'), true);
  assert.equal(h.events.includes('provider:generate'), false);
});

test('consent audit RPC failure releases the reservation and fails closed', async () => {
  const h = harness({ consent: async () => { throw new Error('database unavailable'); } });
  const response = await handleAiGenerationRoute(request(jdInput()), h);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, 'AI_CONSENT_AUDIT_UNAVAILABLE');
  assert.equal(h.events.includes('provider:generate'), false);
});

test('missing durable entitlement adapter blocks before reservation', async () => {
  const h = harness();
  const response = await handleAiGenerationRoute(request(jdInput()), { ...h, entitlements: null });
  assert.equal(response.status, 503);
  assert.equal(h.events.includes('reserve'), false);
});
