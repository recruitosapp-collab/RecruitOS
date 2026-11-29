const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const IDEMPOTENCY = /^[A-Za-z0-9._:-]{8,128}$/;
const MAX_BODY_BYTES = 8192;

function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}
function cookieValue(request) {
  const cookies = String(request.headers.get('cookie') || '').split(';');
  const entry = cookies.map((part) => part.trim()).find((part) => part.startsWith('recruitos_session='));
  if (!entry) return '';
  try { return decodeURIComponent(entry.slice('recruitos_session='.length)); } catch { return ''; }
}
async function readBody(request) {
  const declared = Number(request.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return { error: 'Request body is too large.', status: 413 };
  const reader = request.body?.getReader();
  if (!reader) return { value: {} };
  const decoder = new TextDecoder();
  let total = 0;
  let raw = '';
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      total += part.value?.byteLength || 0;
      if (total > MAX_BODY_BYTES) {
        try { await reader.cancel(); } catch { /* already closed */ }
        return { error: 'Request body is too large.', status: 413 };
      }
      raw += decoder.decode(part.value, { stream: true });
    }
    raw += decoder.decode();
  } catch {
    try { await reader.cancel(); } catch { /* already closed */ }
    return { error: 'Request body could not be read.', status: 400 };
  }
  try {
    const value = raw ? JSON.parse(raw) : {};
    return value && typeof value === 'object' && !Array.isArray(value)
      ? { value } : { error: 'Invalid request body.', status: 400 };
  } catch { return { error: 'Invalid JSON.', status: 400 }; }
}

/** Explicit, owner-approved admin credit grants/revocations. The repository
 * closure binds the tenant; the client cannot select a tenant or grant source. */
export async function handleAiCreditAdjustmentRoute(request, {
  sessions, stores, credits, now = () => Date.now(),
} = {}) {
  const url = new URL(request.url);
  const legacyLedgerAdjustment = url.pathname === '/api/billing/ai-ledger';
  if (!legacyLedgerAdjustment && url.pathname !== '/api/billing/ai-credits/admin-adjustment') return null;
  // Preserve GET /api/billing/ai-ledger for the billing-read handler. The
  // legacy POST accepts arbitrary deltas and has no grant-lot/expiry contract;
  // keep it explicitly closed until the UI moves to the new owner-approved API.
  if (legacyLedgerAdjustment && request.method === 'GET') return null;
  if (legacyLedgerAdjustment && request.method === 'POST') {
    return json({ error: 'The legacy AI-ledger adjustment contract is disabled. Use the owner-approved grant/revoke workflow.', code: 'AI_CREDIT_ADJUSTMENT_CONTRACT_MIGRATION_REQUIRED' }, 409);
  }
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  if (!sessions || !stores || !credits
    || typeof credits.grantAdmin !== 'function' || typeof credits.revokeAdmin !== 'function') {
    return json({ error: 'Durable AI credit adjustment is not configured.', code: 'AI_CREDIT_ADJUSTMENT_NOT_CONFIGURED' }, 503);
  }
  const origin = request.headers.get('origin');
  if (origin) {
    try { if (new URL(origin).origin !== url.origin) return json({ error: 'Origin is not allowed.' }, 403); }
    catch { return json({ error: 'Origin is not allowed.' }, 403); }
  }

  const token = cookieValue(request);
  if (!token) return json({ error: 'Sign in required.' }, 401);
  let session;
  let users;
  try {
    session = await sessions.get(token);
    users = await stores.readStore('users');
  } catch { return json({ error: 'AI credit adjustment authorization is unavailable.' }, 503); }
  if (!session || !Number.isFinite(session.expiresAt) || session.expiresAt <= now()) {
    return json({ error: 'Sign in required.' }, 401);
  }
  if (!Array.isArray(users)) return json({ error: 'Workspace users are unavailable.' }, 503);
  const actor = users.find((user) => user?.id === session.userId && user.active === true);
  if (!actor) return json({ error: 'Sign in required.' }, 401);
  if (actor.isOwner !== true) return json({ error: 'Only the workspace owner can adjust AI credits.' }, 403);

  const parsed = await readBody(request);
  if (parsed.error) return json({ error: parsed.error }, parsed.status);
  const body = parsed.value;
  if (body.confirm !== 'ADJUST_AI_CREDITS') {
    return json({ error: 'Explicit AI credit adjustment confirmation is required.' }, 400);
  }
  const headerKey = String(request.headers.get('idempotency-key') || '').trim();
  const bodyKey = typeof body.idempotencyKey === 'string' ? body.idempotencyKey.trim() : '';
  if (headerKey && bodyKey && headerKey !== bodyKey) return json({ error: 'Idempotency keys do not match.' }, 400);
  const idempotencyKey = headerKey || bodyKey;
  const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
  const creditsValue = body.credits;
  if (!IDEMPOTENCY.test(idempotencyKey) || reason.length < 3 || reason.length > 500
    || !Number.isSafeInteger(creditsValue) || creditsValue < 1 || creditsValue > 1000000) {
    return json({ error: 'A valid idempotency key, reason and positive bounded credit amount are required.' }, 400);
  }

  try {
    if (body.action === 'grant') {
      const expiresAt = typeof body.expiresAt === 'string' ? body.expiresAt.trim() : '';
      if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(expiresAt)
        || !Number.isFinite(Date.parse(expiresAt))) {
        return json({ error: 'Admin credit grants require a future ISO-8601 expiry.' }, 400);
      }
      const result = await credits.grantAdmin({
        actorId: actor.id, credits: creditsValue, reason, idempotencyKey, expiresAt,
      });
      if (!result || result.allowed !== true || result.status !== 'granted' || !UUID.test(String(result.grantEntryId || ''))) {
        throw new Error('Admin AI credit grant result is invalid.');
      }
      return json({
        ok: true, duplicate: result.duplicate === true, status: result.status,
        grantEntryId: result.grantEntryId, credits: result.credits, expiresAt: result.expiresAt,
      }, 200);
    }
    if (body.action === 'revoke') {
      const grantEntryId = typeof body.grantEntryId === 'string' ? body.grantEntryId.trim() : '';
      if (!UUID.test(grantEntryId)) return json({ error: 'A valid admin credit grant ID is required.' }, 400);
      const result = await credits.revokeAdmin({
        actorId: actor.id, grantEntryId, credits: creditsValue, reason, idempotencyKey,
      });
      if (!result || result.allowed !== true || result.status !== 'revoked' || result.grantEntryId !== grantEntryId) {
        throw new Error('Admin AI credit revocation result is invalid.');
      }
      return json({
        ok: true, duplicate: result.duplicate === true, status: result.status,
        grantEntryId: result.grantEntryId, credits: result.credits,
      }, 200);
    }
    return json({ error: 'Unsupported AI credit adjustment action.' }, 400);
  } catch {
    return json({ error: 'AI credit adjustment could not be reconciled safely. Retry with the same idempotency key.' }, 503);
  }
}
