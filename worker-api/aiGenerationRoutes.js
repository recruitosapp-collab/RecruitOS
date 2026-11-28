import { createDefaultRoles } from './defaultRoles.js';
import { getAiUsageMonth, normalizeAiCreditReservationInput } from './aiCreditReservation.js';
import { readRawBody } from './readBillingBody.js';

const TASKS = new Set(['match', 'jd', 'cv', 'email']);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_BODY_BYTES = 300_000;
const MAX_PROMPT_CHARS = 250_000;
const MAX_SUBJECT_REFS = 50;

function subjectReferences(value, task) {
  if (value == null) value = [];
  if (!Array.isArray(value) || value.length > MAX_SUBJECT_REFS) throw new TypeError('AI subject references are invalid.');
  const refs = value.map((item) => typeof item === 'string' ? item.trim().toLowerCase() : '');
  if (refs.some((item) => !UUID_PATTERN.test(item)) || new Set(refs).size !== refs.length) {
    throw new TypeError('AI subject references are invalid.');
  }
  if (['cv', 'match', 'email'].includes(task) && refs.length === 0) {
    throw new TypeError('Candidate-related AI tasks require an opaque candidate reference.');
  }
  return refs;
}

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

async function readJson(request, maxBytes = MAX_BODY_BYTES) {
  const limited = await readRawBody(request, maxBytes);
  if (limited.error) return limited;
  if (limited.bytes.byteLength === 0) return { value: {} };
  let raw;
  try {
    raw = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(limited.bytes);
  } catch {
    return { error: 'Invalid JSON.', status: 400 };
  }
  try {
    const value = JSON.parse(raw);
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
  const canUseAi = Boolean(actor.isOwner)
    || (role?.canEdit === true && Array.isArray(role.modules) && role.modules.includes('AI Assistant'));
  if (!canUseAi) return { response: json({ error: 'Your role cannot use AI Assistant.' }, 403) };
  if (typeof actor.id !== 'string' || !actor.id.trim() || actor.id.length > 128) {
    return { response: json({ error: 'Workspace user identity is invalid.' }, 503) };
  }
  return { actor };
}

/**
 * Worker-native, review-first AI generation endpoint.
 * Route registration belongs to Platform Foundation; this handler deliberately
 * never returns null for an enabled route's missing auth/provider/RPC dependency.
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
  if (url.pathname !== '/api/ai/generate') return null;
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  if (!originAllowed(request, url)) return json({ error: 'Origin is not allowed.' }, 403);
  if (!sessions || !stores || !credits || typeof credits.reserve !== 'function'
    || typeof credits.settle !== 'function' || typeof consent?.authorizeAndAudit !== 'function'
    || typeof entitlements?.getAiCreditSnapshot !== 'function' || typeof provider?.generate !== 'function') {
    return json({ error: 'Worker AI generation is not configured.', code: 'AI_WORKER_NOT_CONFIGURED' }, 503);
  }
  let auth;
  try { auth = await authenticate(request, sessions, stores, now); }
  catch { return json({ error: 'AI access could not be verified. Try again.' }, 503); }
  if (auth.response) return auth.response;

  let parsed;
  try { parsed = await readJson(request); }
  catch { return json({ error: 'AI request could not be read.' }, 400); }
  if (parsed.error) return json({ error: parsed.error }, parsed.status);

  const input = parsed.value;
  const task = typeof input.task === 'string' ? input.task : '';
  const prompt = typeof input.prompt === 'string' ? input.prompt.trim() : '';
  const headerKey = String(request.headers.get('idempotency-key') || '').trim();
  const bodyKey = typeof input.idempotencyKey === 'string' ? input.idempotencyKey.trim() : '';
  if (headerKey && bodyKey && headerKey !== bodyKey) {
    return json({ error: 'Idempotency key header and body do not match.' }, 400);
  }
  const generationId = headerKey || bodyKey;

  if (!TASKS.has(task) || !prompt || prompt.length > MAX_PROMPT_CHARS
    || !UUID_PATTERN.test(generationId)) {
    return json({ error: 'Choose a supported AI task, provide a prompt within the size limit, and send a UUID idempotency key.' }, 400);
  }

  let subjectRefs;
  try { subjectRefs = subjectReferences(input.subjectRefs, task); }
  catch { return json({ error: 'Provide valid opaque subject references for candidate-related AI tasks.' }, 400); }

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
      subjectRefs,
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
    return json({ error: 'Approved external AI processing consent is required.', code: 'AI_PROCESSING_CONSENT_REQUIRED' }, 403);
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
        error: 'AI generation failed and reservation release could not be confirmed.',
        code: 'AI_RESERVATION_RELEASE_PENDING',
      }, 503);
    }
    const releaseConfirmed = (release.allowed && release.status === 'released') || release.status === 'expired';
    if (!releaseConfirmed) {
      return json({
        error: 'AI generation failed and reservation release is not confirmed.',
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
    // Do not return generated content unless the durable usage entry is confirmed.
    // The reservation remains leased and can be safely reconciled/expired later.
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


/**
 * Lists only the Gemini model explicitly configured for this Worker.
 * This is configuration discovery, not a provider probe: it makes no external
 * request and never exposes the Gemini secret. Generation remains separately
 * gated by durable consent, entitlement and credit reservation checks.
 */
export async function handleAiModelsRoute(request, {
  sessions,
  stores,
  provider,
  capabilities = {},
  now = () => Date.now(),
} = {}) {
  const url = new URL(request.url);
  if (url.pathname !== '/api/ai/models') return null;
  if (request.method !== 'GET') return json({ error: 'Method not allowed.' }, 405);
  if (!originAllowed(request, url)) return json({ error: 'Origin is not allowed.' }, 403);
  if (!sessions || !stores) {
    return json({ error: 'Worker AI model discovery is not configured.', code: 'AI_MODELS_NOT_CONFIGURED' }, 503);
  }

  let auth;
  try { auth = await authenticate(request, sessions, stores, now); }
  catch { return json({ error: 'AI access could not be verified. Try again.' }, 503); }
  if (auth.response) return auth.response;

  const model = typeof provider?.model === 'string' ? provider.model.trim() : '';
  if (provider?.ready !== true || !/^[A-Za-z0-9._-]{1,80}$/.test(model)) {
    return json({ error: 'Gemini Worker model configuration is unavailable.', code: 'GEMINI_MODEL_UNAVAILABLE' }, 503);
  }

  return json({
    models: [model],
    provider: 'gemini',
    runtime: 'cloudflare-worker',
    configured: true,
    capabilities: { resumeTextExtraction: capabilities.resumeTextExtraction === true },
  });
}


const MAX_RESUME_EXTRACTION_BODY_BYTES = 280_000;
const MAX_RESUME_TEXT_BYTES = 200_000;
const TEXT_RESUME_DATA_URL = /^data:text\\/plain(?:;charset=utf-8)?;base64,([A-Za-z0-9+/]*={0,2})$/i;
const INVALID_TEXT_CONTROL_CHARS = /[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F\\u007F]/;

/**
 * Extracts only UTF-8 plain-text resumes inside the Worker. This is local
 * decoding, not external AI processing: it stores no file, calls no provider,
 * and reserves no AI credits. PDF/DOCX remain explicitly unsupported here.
 */
export async function handleAiResumeExtractionRoute(request, {
  sessions,
  stores,
  now = () => Date.now(),
} = {}) {
  const url = new URL(request.url);
  if (url.pathname !== '/api/ai/extract-resume') return null;
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  if (!originAllowed(request, url)) return json({ error: 'Origin is not allowed.' }, 403);

  const contentType = String(request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (contentType !== 'application/json') {
    return json({ error: 'Resume extraction requires an application/json request.' }, 415);
  }
  if (!sessions || !stores) {
    return json({ error: 'Worker resume extraction is not configured.', code: 'AI_RESUME_EXTRACTION_NOT_CONFIGURED' }, 503);
  }

  let auth;
  try { auth = await authenticate(request, sessions, stores, now); }
  catch { return json({ error: 'AI access could not be verified. Try again.' }, 503); }
  if (auth.response) return auth.response;

  let parsed;
  try { parsed = await readJson(request, MAX_RESUME_EXTRACTION_BODY_BYTES); }
  catch { return json({ error: 'Resume request could not be read.' }, 400); }
  if (parsed.error) return json({ error: parsed.error }, parsed.status);

  const fileName = typeof parsed.value.fileName === 'string' ? parsed.value.fileName.trim() : '';
  if (!fileName || fileName.length > 200 || /[\\\\/\\u0000-\\u001f\\u007f]/.test(fileName) || !/\\.txt$/i.test(fileName)) {
    return json({ error: 'Cloudflare Worker resume extraction currently supports UTF-8 TXT files only.', code: 'AI_RESUME_FORMAT_UNSUPPORTED' }, 415);
  }

  const dataUrl = typeof parsed.value.dataUrl === 'string' ? parsed.value.dataUrl : '';
  const match = TEXT_RESUME_DATA_URL.exec(dataUrl);
  if (!match) {
    return json({ error: 'Provide a valid base64 UTF-8 text resume.', code: 'AI_RESUME_DATA_URL_INVALID' }, 400);
  }

  const encoded = match[1];
  if (!encoded || encoded.length > Math.ceil(MAX_RESUME_TEXT_BYTES / 3) * 4 || encoded.length % 4 !== 0) {
    return json({ error: 'Resume text is empty or exceeds the 200 KB Worker limit.', code: 'AI_RESUME_TOO_LARGE' }, encoded ? 413 : 400);
  }

  let binary;
  try {
    binary = atob(encoded);
    if (btoa(binary) !== encoded) throw new Error('non-canonical base64');
  } catch {
    return json({ error: 'Resume data is not valid canonical base64.', code: 'AI_RESUME_DATA_INVALID' }, 400);
  }
  if (binary.length > MAX_RESUME_TEXT_BYTES) {
    return json({ error: 'Resume text exceeds the 200 KB Worker limit.', code: 'AI_RESUME_TOO_LARGE' }, 413);
  }

  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);

  let text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch {
    return json({ error: 'Resume TXT must contain valid UTF-8 text.', code: 'AI_RESUME_UTF8_INVALID' }, 400);
  }
  if (INVALID_TEXT_CONTROL_CHARS.test(text)) {
    return json({ error: 'Resume TXT contains unsupported control characters.', code: 'AI_RESUME_TEXT_INVALID' }, 400);
  }

  text = text.replace(/\\r\\n?/g, '\\n').normalize('NFC').trim();
  if (!text) return json({ error: 'Resume TXT is empty.' }, 400);
  if (text.length > MAX_RESUME_TEXT_BYTES) {
    return json({ error: 'Resume text exceeds the 200 KB Worker limit.', code: 'AI_RESUME_TOO_LARGE' }, 413);
  }

  let extractedAt;
  try {
    const timestamp = new Date(now());
    if (!Number.isFinite(timestamp.getTime())) throw new Error('invalid clock');
    extractedAt = timestamp.toISOString();
  } catch {
    return json({ error: 'Worker clock is unavailable.' }, 503);
  }

  return json({
    text,
    fileName,
    format: 'txt',
    warnings: [],
    extractedAt,
    stored: false,
    processing: 'local-worker-text-decoding',
  });
}
