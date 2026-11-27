const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const IDEMPOTENCY = /^[A-Za-z0-9._:-]{8,128}$/;
function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}
function cookieValue(request) {
  const parts = String(request.headers.get('cookie') || '').split(';');
  const entry = parts.map((part) => part.trim()).find((part) => part.startsWith('recruitos_session='));
  if (!entry) return '';
  try { return decodeURIComponent(entry.slice('recruitos_session='.length)); } catch { return ''; }
}
async function bodyOf(request) {
  const declaredLength = Number(request.headers.get('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > 8192) {
    return { error: 'Request is too large.', status: 413 };
  }
  const reader = request.body?.getReader();
  if (!reader) return { value: {} };
  const decoder = new TextDecoder();
  let total = 0;
  let raw = '';
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      total += chunk.value?.byteLength || 0;
      if (total > 8192) {
        try { await reader.cancel(); } catch { /* stream already closed */ }
        return { error: 'Request is too large.', status: 413 };
      }
      raw += decoder.decode(chunk.value, { stream: true });
    }
    raw += decoder.decode();
  } catch {
    try { await reader.cancel(); } catch { /* already closed */ }
    return { error: 'Request body could not be read.', status: 400 };
  }
  try {
    const value = raw ? JSON.parse(raw) : {};
    return value && typeof value === 'object' && !Array.isArray(value) ? { value } : { error: 'Invalid request body.', status: 400 };
  } catch { return { error: 'Invalid JSON.', status: 400 }; }
}

/** Owner-approved, idempotent refund endpoint. No refund occurs without the
 * explicit confirmation token in the request and the database owner check. */
export async function handleAiCreditRefundRoute(request, {
  sessions, stores, credits, now = () => Date.now(),
} = {}) {
  const url = new URL(request.url);
  if (url.pathname !== '/api/billing/ai-credits/refund') return null;
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  if (!sessions || !stores || !credits || typeof credits.refund !== 'function') {
    return json({ error: 'Durable AI credit refund is not configured.', code: 'AI_REFUND_NOT_CONFIGURED' }, 503);
  }
  const origin = request.headers.get('origin');
  if (origin) {
    try { if (new URL(origin).origin !== url.origin) return json({ error: 'Origin is not allowed.' }, 403); }
    catch { return json({ error: 'Origin is not allowed.' }, 403); }
  }
  const token = cookieValue(request);
  if (!token) return json({ error: 'Sign in required.' }, 401);
  let session; let users;
  try { session = await sessions.get(token); users = await stores.readStore('users'); }
  catch { return json({ error: 'Refund authorization is unavailable.' }, 503); }
  if (!session || !Number.isFinite(session.expiresAt) || session.expiresAt <= now()) return json({ error: 'Sign in required.' }, 401);
  if (!Array.isArray(users)) return json({ error: 'Workspace users are unavailable.' }, 503);
  const actor = users.find((user) => user?.id === session.userId && user.active === true);
  if (!actor) return json({ error: 'Sign in required.' }, 401);
  if (actor.isOwner !== true) return json({ error: 'Only the workspace owner can approve an AI credit refund.' }, 403);

  const parsed = await bodyOf(request);
  if (parsed.error) return json({ error: parsed.error }, parsed.status);
  const body = parsed.value;
  const generationId = typeof body.generationId === 'string' ? body.generationId.trim() : '';
  const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
  const headerKey = String(request.headers.get('idempotency-key') || '').trim();
  const bodyKey = typeof body.idempotencyKey === 'string' ? body.idempotencyKey.trim() : '';
  const idempotencyKey = headerKey || bodyKey;
  if (headerKey && bodyKey && headerKey !== bodyKey) return json({ error: 'Idempotency keys do not match.' }, 400);
  if (body.confirm !== 'REFUND_AI_CREDIT' || !UUID.test(generationId)
    || reason.length < 3 || reason.length > 500 || !IDEMPOTENCY.test(idempotencyKey)) {
    return json({ error: 'Explicit owner confirmation, generation ID, reason and idempotency key are required.' }, 400);
  }
  try {
    const result = await credits.refund({ generationId, actorId: actor.id, reason, idempotencyKey });
    if (result.allowed !== true) return json({ error: 'AI credit refund was not authorized.', status: result.status || 'rejected' }, 409);
    return json({ ok: true, duplicate: result.duplicate === true, status: result.status || 'refunded' }, 200);
  } catch {
    return json({ error: 'AI credit refund could not be reconciled safely. Retry with the same idempotency key.' }, 503);
  }
}
