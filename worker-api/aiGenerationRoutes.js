import { createDefaultRoles } from '../shared/defaultRoles.js';
import { getAiUsageMonth, normalizeAiCreditReservationInput } from './aiCreditReservation.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_BODY_BYTES = 300_000;

async function releaseReservation(credits, generationId) {
  const result = await credits.settle({ generationId, outcome: 'failure' });
  return (result.allowed && result.status === 'released') || result.status === 'expired';
}

function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

function cookieValue(request, name) {
  const cookies = String(request.headers.get('cookie') || '').split(';');
  const item = cookies.map((part) => part.trim()).find((part) => part.startsWith(name + '='));
  if (!item) return '';
  try { return decodeURIComponent(item.slice(name.length + 1)); } catch { return ''; }
}

async function readJson(request) {
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) {
    return { error: 'Request is too large.', status: 413 };
  }
  try {
    const value = raw ? JSON.parse(raw) : {};
    return value && typeof value === 'object' && !Array.isArray(value)
      ? { value }
      : { error: 'Request body must be a JSON object.', status: 400 };
  } catch {
    return { error: 'Invalid JSON.', status: 400 };
  }
}

function originAllowed(request, url) {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  try { return new URL(origin).origin === url.origin; }
  catch { return false; }
}

async function authenticate(request, sessions, stores, now) {
  const token = cookieValue(request, 'recruitos_session');
  if (!token) return { response: json({ error: 'Sign in required.' }, 401) };

  const users = await stores.readStore('users');
  // Unlike transitional routes, AI generation never falls through to Render
  // when the Worker auth store is absent or not yet migrated.
  if (!Array.isArray(users)) {
    return { response: json({ error: 'Worker authentication store is unavailable.', code: 'AI_AUTH_STORE_UNAVAILABLE' }, 503) };
  }

  const session = await sessions.get(token);
  if (!session || !Number.isFinite(session.expiresAt) || session.expiresAt <= now()) {
    return { response: json({ error: 'Sign in required.' }, 401) };
  }
  const actor = users.find((user) => user?.id === session.userId && user.active === true);
  if (!actor) {
    await sessions.revoke(token);
    return { response: json({ error: 'Sign in required.' }, 401) };
  }

  const storedRoles = await stores.readStore('roles');
  const roles = storedRoles == null ? createDefaultRoles() : storedRoles;
  if (!Array.isArray(roles)) {
    return { response: json({ error: 'Worker role store is unavailable.' }, 503) };
  }
  const role = roles.find((item) => item?.id === actor.roleId)
    || roles.find((item) => item?.name === actor.role);
  const isOwnerSnapshot = actor.isOwner === true || actor.isOwner === 'true';
  const canUseAi = isOwnerSnapshot
    || (role?.canEdit === true && Array.isArray(role.modules) && role.modules.includes('AI Assistant'));
  if (!canUseAi) return { response: json({ error: 'Your role cannot use AI Assistant.' }, 403) };
  if (typeof actor.id !== 'string' || !actor.id.trim() || actor.id.length > 128) {
    return { response: json({ error: 'Workspace user identity is invalid.' }, 503) };
  }
  return { actor, role, isOwnerSnapshot };
}

const GEMINI_GENERATE_PATH = '/api/ai/gemini/generate';
const GEMINI_CONSENT_PATH = '/api/ai/gemini/consent';
const LOCAL_AI_MODELS_PATH = '/api/ai/models';
const LOCAL_AI_GENERATE_PATH = '/api/ai/generate';
const LOCAL_AI_UNAVAILABLE_MESSAGE = 'Local Ollama cannot run inside a Cloudflare Worker or reach your device. Use the separately consented Gemini job-description flow, or run RecruitOS with a local backend and Ollama.';
const CURRENT_TENANT_CONSENT_VERSION = 'recruitos-external-ai-v1';

function safeJobDescriptionField(value, name, max, required = false) {
  if (value == null) value = '';
  if (typeof value !== 'string') throw new TypeError(name + ' must be text.');
  const normalized = value.trim();
  if ((required && !normalized) || normalized.length > max || /[\u0000-\u001f\u007f]/.test(normalized)
    || /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(normalized)
    || /(?:\+?\d[\d\s().-]{8,}\d)/.test(normalized)) {
    throw new TypeError(name + ' is invalid or contains personal contact data.');
  }
  return normalized;
}

function safeRequirementDescription(value) {
  if (value == null) return '';
  if (typeof value !== 'string') throw new TypeError('Requirement description must be text.');
  return safeJobDescriptionField(value.replace(/\s+/g, ' '), 'Requirement description', 4_000);
}

/**
 * Worker-native Gemini route. Candidate-bearing prompts are deliberately not
 * accepted here: Gemini currently receives only structured, non-candidate JD
 * fields. The legacy /api/ai/generate Ollama endpoint remains untouched.
 */
export async function handleAiGenerationRoute(request, {
  sessions,
  stores,
  credits,
  consent,
  entitlements,
  provider,
  now = () => Date.now(),
} = {}) {
  const url = new URL(request.url);
  const isGenerate = url.pathname === GEMINI_GENERATE_PATH;
  const isConsent = url.pathname === GEMINI_CONSENT_PATH;
  const isLocalModels = url.pathname === LOCAL_AI_MODELS_PATH;
  const isLocalGenerate = url.pathname === LOCAL_AI_GENERATE_PATH;
  const isLocalCompatibility = isLocalModels || isLocalGenerate;
  if (!isGenerate && !isConsent && !isLocalCompatibility) return null;

  const methodAllowed = isGenerate || isLocalGenerate
    ? request.method === 'POST'
    : isLocalModels
      ? request.method === 'GET'
      : ['GET', 'POST'].includes(request.method);
  if (!methodAllowed) return json({ error: 'Method not allowed.' }, 405);
  if (!originAllowed(request, url) || (request.method === 'POST' && !request.headers.get('origin'))) {
    return json({ error: 'A same-origin request is required.' }, 403);
  }
  if (!sessions || !stores || !credits) {
    return json({ error: 'Worker AI access is not configured.', code: 'AI_WORKER_NOT_CONFIGURED' }, 503);
  }

  let auth;
  try { auth = await authenticate(request, sessions, stores, now); }
  catch { return json({ error: 'AI access could not be verified. Try again.' }, 503); }
  if (auth.response) return auth.response;

  // A cached users.isOwner snapshot is only a routing hint. Confirm active
  // owner membership and the matching owner snapshot in one database RPC
  // before allowing owner-only consent or owner permission bypasses.
  if (auth.isOwnerSnapshot) {
    if (typeof credits.assertOwner !== 'function') {
      return json({ error: 'Current workspace owner membership verification is unavailable.', code: 'AI_OWNER_AUTHORIZATION_UNAVAILABLE' }, 503);
    }
    try { await credits.assertOwner({ actorId: auth.actor.id }); }
    catch (error) {
      const status = [400, 401, 403, 404].includes(Number(error?.status)) ? 403 : 503;
      return json({ error: 'Current workspace owner membership could not be verified.', code: 'AI_OWNER_AUTHORIZATION_FAILED' }, status);
    }
  }

  if (isLocalCompatibility) {
    return json({
      error: LOCAL_AI_UNAVAILABLE_MESSAGE,
      code: 'LOCAL_AI_PROVIDER_UNAVAILABLE',
      provider: 'local-ollama',
      edgeRuntime: true,
    }, 503);
  }

  if (isConsent) {
    if (!auth.isOwnerSnapshot) return json({ error: 'Only the active workspace owner can manage external AI consent.' }, 403);
    if (request.method === 'GET') {
      if (typeof consent?.readConsent !== 'function') {
        return json({ error: 'Tenant AI consent management is not configured.', code: 'AI_CONSENT_NOT_CONFIGURED' }, 503);
      }
      try {
        return json({ consent: await consent.readConsent({ actorId: auth.actor.id }) });
      } catch {
        return json({ error: 'Tenant AI consent could not be read.', code: 'AI_CONSENT_READ_UNAVAILABLE' }, 503);
      }
    }

    if (typeof consent?.setConsent !== 'function') {
      return json({ error: 'Tenant AI consent management is not configured.', code: 'AI_CONSENT_NOT_CONFIGURED' }, 503);
    }
    let parsed;
    try { parsed = await readJson(request); }
    catch { return json({ error: 'AI consent request could not be read.' }, 400); }
    if (parsed.error) return json({ error: parsed.error }, parsed.status);
    const input = parsed.value;
    const action = typeof input.action === 'string' ? input.action : '';
    const consentVersion = typeof input.consentVersion === 'string' ? input.consentVersion.trim() : '';
    const evidenceRef = typeof input.evidenceRef === 'string' ? input.evidenceRef.trim() : '';
    const idempotencyKey = typeof input.idempotencyKey === 'string' ? input.idempotencyKey.trim() : '';
    if (input.scope !== 'tenant' || input.subjectRef != null
      || !['grant', 'withdraw'].includes(action)
      || consentVersion !== CURRENT_TENANT_CONSENT_VERSION
      || !/^[A-Za-z0-9._:-]{3,128}$/.test(evidenceRef)
      || !UUID_PATTERN.test(idempotencyKey)) {
      return json({ error: 'Tenant consent action, version, evidence reference or idempotency key is invalid.' }, 400);
    }
    try {
      const result = await consent.setConsent({
        actorId: auth.actor.id,
        action,
        consentVersion,
        evidenceRef,
        idempotencyKey,
      });
      return json({ consent: result });
    } catch {
      return json({ error: 'Tenant consent mutation was not confirmed. Verify owner membership and retry with the same idempotency key.', code: 'AI_CONSENT_MUTATION_UNAVAILABLE' }, 503);
    }
  }

  if (typeof credits.reserve !== 'function' || typeof credits.settle !== 'function'
    || typeof consent?.authorizeAndAudit !== 'function'
    || typeof entitlements?.getAiCreditSnapshot !== 'function'
    || typeof provider?.generate !== 'function') {
    return json({ error: 'Worker Gemini generation is not configured.', code: 'GEMINI_WORKER_NOT_CONFIGURED' }, 503);
  }

  let parsed;
  try { parsed = await readJson(request); }
  catch { return json({ error: 'Gemini request could not be read.' }, 400); }
  if (parsed.error) return json({ error: parsed.error }, parsed.status);
  const input = parsed.value;
  const task = typeof input.task === 'string' ? input.task : '';
  if (!['jd', 'match', 'cv', 'email'].includes(task)) {
    return json({ error: 'Choose a supported Gemini task.', code: 'GEMINI_TASK_UNSUPPORTED' }, 400);
  }
  if (task !== 'jd') {
    return json({
      error: 'Gemini currently supports structured job-description drafts only. Candidate matching, CV parsing and recruitment email prompts remain local-only until record-bound consent and data sourcing are implemented.',
      code: 'GEMINI_CANDIDATE_TASKS_DISABLED',
    }, 409);
  }
  if (!auth.isOwnerSnapshot && !(Array.isArray(auth.role?.modules) && auth.role.modules.includes('Requirements'))) {
    return json({ error: 'Your role cannot access tenant requirements for Gemini generation.', code: 'GEMINI_REQUIREMENT_PERMISSION_REQUIRED' }, 403);
  }
  if (['prompt', 'subjectRefs', 'candidateIds', 'jobTitle', 'skills', 'experience', 'location'].some((key) => input[key] !== undefined)) {
    return json({ error: 'Gemini job-description generation accepts a tenant-owned requirement ID only; free-form prompts and client-supplied content are not accepted.', code: 'GEMINI_RECORD_BOUND_INPUT_REQUIRED' }, 400);
  }
  const requirementId = typeof input.requirementId === 'string' ? input.requirementId.trim() : '';
  if (!requirementId || requirementId.length > 128 || /[\r\n]/.test(requirementId)) {
    return json({ error: 'Select a valid tenant-owned requirement.', code: 'GEMINI_REQUIREMENT_REQUIRED' }, 400);
  }
  let workspace;
  try { workspace = await stores.readStore('workspace'); }
  catch { return json({ error: 'Tenant workspace data is unavailable.', code: 'GEMINI_WORKSPACE_UNAVAILABLE' }, 503); }
  if (!workspace || typeof workspace !== 'object' || Array.isArray(workspace) || !Array.isArray(workspace.requirements)) {
    return json({ error: 'Tenant requirements are unavailable.', code: 'GEMINI_REQUIREMENTS_UNAVAILABLE' }, 503);
  }
  const requirement = workspace.requirements.find((item) => String(item?.id ?? '') === requirementId);
  if (!requirement) return json({ error: 'Requirement was not found in this workspace.' }, 404);

  let jobTitle;
  let skills;
  let experience;
  let location;
  let description;
  try {
    jobTitle = safeJobDescriptionField(requirement.role || requirement.title || '', 'Job title', 200, true);
    const skillValue = Array.isArray(requirement.skills) ? requirement.skills.join(', ') : (requirement.skills || '');
    skills = safeJobDescriptionField(skillValue, 'Skills', 3_000);
    experience = safeJobDescriptionField(requirement.experience || '', 'Experience', 200);
    location = safeJobDescriptionField(requirement.location || '', 'Location', 200);
    description = safeRequirementDescription(requirement.description || '');
  } catch {
    return json({ error: 'The selected requirement contains invalid or personal contact data and cannot be sent to Gemini.' }, 400);
  }
  const prompt = [
    'Write an inclusive, clear, non-discriminatory recruitment job description.',
    'Use only the tenant-owned requirement fields supplied below. Do not invent company facts, benefits, compensation, or legal requirements.',
    'Mark missing specifics as [Confirm]. Use sections: About the role, Responsibilities, Required qualifications, Preferred qualifications, Location and compensation details.',
    'Keep it editable and concise.',
    '',
    'JOB TITLE',
    jobTitle,
    '',
    'SKILLS',
    skills || '[Confirm required skills]',
    '',
    'EXPERIENCE',
    experience || '[Confirm experience range]',
    '',
    'LOCATION',
    location || '[Confirm location]',
    '',
    'EXISTING REQUIREMENT DESCRIPTION',
    description || '[Confirm responsibilities and role context]',
  ].join('\n');

  const headerKey = String(request.headers.get('idempotency-key') || '').trim();
  const bodyKey = typeof input.idempotencyKey === 'string' ? input.idempotencyKey.trim() : '';
  if (headerKey && bodyKey && headerKey !== bodyKey) {
    return json({ error: 'Idempotency key header and body do not match.' }, 400);
  }
  const generationId = headerKey || bodyKey;
  if (!UUID_PATTERN.test(generationId)) {
    return json({ error: 'A UUID idempotency key is required.' }, 400);
  }

  if (provider.ready === false) {
    return json({ error: 'Gemini is not configured as a Cloudflare Worker secret.', code: 'GEMINI_SECRET_MISSING' }, 503);
  }

  let timestamp;
  try {
    timestamp = new Date(now());
    if (!Number.isFinite(timestamp.getTime())) throw new Error('invalid clock');
  } catch {
    return json({ error: 'Worker clock is unavailable.' }, 503);
  }
  const month = getAiUsageMonth(timestamp);

  let snapshot;
  try {
    snapshot = await entitlements.getAiCreditSnapshot({
      actorId: auth.actor.id,
      generationId,
      month,
    });
    if (!snapshot || snapshot.source !== 'durable'
      || typeof snapshot.snapshotId !== 'string' || !snapshot.snapshotId.trim() || snapshot.snapshotId.length > 128
      || typeof snapshot.planId !== 'string' || !snapshot.planId.trim() || snapshot.planId.length > 64
      || typeof snapshot.planVersion !== 'string' || !snapshot.planVersion.trim() || snapshot.planVersion.length > 128
      || (snapshot.includedCredits !== null && (!Number.isSafeInteger(snapshot.includedCredits) || snapshot.includedCredits < 0))
      || !Number.isSafeInteger(snapshot.priorUsageCredits) || snapshot.priorUsageCredits < 0
      || typeof snapshot.enforcementEnabled !== 'boolean') {
      throw new Error('Durable plan-versioned AI entitlement snapshot is invalid.');
    }
  } catch {
    return json({ error: 'A durable plan-versioned AI entitlement snapshot is unavailable.', code: 'AI_ENTITLEMENT_SNAPSHOT_UNAVAILABLE' }, 503);
  }

  let reservationInput;
  try {
    reservationInput = normalizeAiCreditReservationInput({
      month,
      task,
      generationId,
      snapshotId: snapshot.snapshotId,
      planId: snapshot.planId,
      planVersion: snapshot.planVersion,
      includedCredits: snapshot.includedCredits,
      priorUsageCredits: snapshot.priorUsageCredits,
      enforcementEnabled: snapshot.enforcementEnabled,
      actorId: auth.actor.id,
    });
  } catch {
    return json({ error: 'Workspace AI credit configuration is invalid.' }, 503);
  }

  let reservation;
  try { reservation = await credits.reserve(reservationInput); }
  catch { return json({ error: 'AI credit reservation could not be confirmed.' }, 503); }

  if (reservation.duplicate) {
    return json({
      error: 'This AI generation key has already been used.',
      code: 'AI_GENERATION_DUPLICATE',
      status: reservation.status,
    }, 409);
  }
  if (!reservation.allowed) {
    if (reservation.reason === 'AI credits exhausted') {
      return json({
        error: 'Monthly AI credits are exhausted for this workspace.',
        code: 'AI_CREDITS_EXHAUSTED',
        check: reservation.check,
      }, 429);
    }
    return json({ error: 'AI generation reservation was not approved.', code: 'AI_RESERVATION_DENIED' }, 409);
  }

  let consentAudit;
  try {
    consentAudit = await consent.authorizeAndAudit({
      actorId: auth.actor.id,
      generationId,
      task,
      provider: 'gemini',
      purpose: 'external_ai_processing',
      subjectRefs: [],
    });
  } catch {
    let released = false;
    try { released = await releaseReservation(credits, generationId); } catch {}
    return json({
      error: 'External AI processing consent could not be verified and audited.',
      code: released ? 'AI_CONSENT_AUDIT_UNAVAILABLE' : 'AI_RESERVATION_RELEASE_PENDING',
    }, 503);
  }
  if (!consentAudit?.allowed || typeof consentAudit.auditReference !== 'string'
    || !consentAudit.auditReference.trim() || consentAudit.auditReference.length > 128) {
    let released = false;
    try { released = await releaseReservation(credits, generationId); } catch {}
    if (!released) {
      return json({ error: 'AI consent was not confirmed and reservation release is pending.', code: 'AI_RESERVATION_RELEASE_PENDING' }, 503);
    }
    return json({ error: 'Approved workspace external-AI consent is required.', code: 'AI_PROCESSING_CONSENT_REQUIRED' }, 403);
  }

  let generated;
  try {
    generated = await provider.generate({ task, prompt });
    if (!generated || typeof generated.text !== 'string' || !generated.text.trim() || generated.text.length > 50_000) {
      throw new Error('Provider returned an invalid draft.');
    }
  } catch (error) {
    let release;
    try { release = await credits.settle({ generationId, outcome: 'failure' }); }
    catch {
      return json({
        error: 'Gemini generation failed and reservation release could not be confirmed.',
        code: 'AI_RESERVATION_RELEASE_PENDING',
      }, 503);
    }
    const releaseConfirmed = (release.allowed && release.status === 'released') || release.status === 'expired';
    if (!releaseConfirmed) {
      return json({
        error: 'Gemini generation failed and reservation release is not confirmed.',
        code: 'AI_RESERVATION_RELEASE_PENDING',
      }, 503);
    }
    return json({
      error: error?.name === 'TimeoutError' ? 'Gemini timed out. No draft was returned.' : 'Gemini could not generate a draft.',
      code: error?.name === 'TimeoutError' ? 'GEMINI_TIMEOUT' : 'AI_GENERATION_FAILED',
      creditReservation: release.status,
    }, error?.name === 'TimeoutError' ? 504 : 502);
  }

  let settlement;
  try { settlement = await credits.settle({ generationId, outcome: 'success' }); }
  catch {
    return json({
      error: 'AI draft was generated but credit settlement could not be confirmed. Retry with a new request only after reconciliation.',
      code: 'AI_CREDIT_SETTLEMENT_PENDING',
      reservationId: reservation.reservationId,
    }, 503);
  }
  if (!settlement.allowed || settlement.status !== 'committed') {
    return json({
      error: 'AI draft was not returned because its credit settlement was not committed.',
      code: 'AI_CREDIT_SETTLEMENT_REJECTED',
      reservationStatus: settlement.status,
    }, 503);
  }

  return json({
    content: generated.text.trim(),
    model: generated.model || provider.model || 'gemini',
    provider: generated.provider || 'gemini',
    task,
    generatedAt: timestamp.toISOString(),
    aiCredit: { charged: 1, duplicate: false, month, bucket: reservation.bucket },
    review: { required: true, consequentialActionsTaken: false },
  });
}
