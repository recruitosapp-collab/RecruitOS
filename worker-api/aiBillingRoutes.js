import { createDefaultRoles } from './defaultRoles.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}
function cookieValue(request, name) {
  const item = String(request.headers.get('cookie') || '').split(';').map((part) => part.trim()).find((part) => part.startsWith(name + '='));
  if (!item) return '';
  try { return decodeURIComponent(item.slice(name.length + 1)); } catch { return ''; }
}
function originAllowed(request, url) {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  try { return new URL(origin).origin === url.origin; } catch { return false; }
}
async function readJson(request) {
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > 16_384) return { error: 'Request is too large.', status: 413 };
  try {
    const value = raw ? JSON.parse(raw) : {};
    return value && typeof value === 'object' && !Array.isArray(value)
      ? { value } : { error: 'Request body must be a JSON object.', status: 400 };
  } catch { return { error: 'Invalid JSON.', status: 400 }; }
}
async function authenticate(request, sessions, stores, now) {
  const token = cookieValue(request, 'recruitos_session');
  if (!token) return { response: json({ error: 'Sign in required.' }, 401) };
  const users = await stores.readStore('users');
  if (!Array.isArray(users)) return { response: json({ error: 'Worker authentication store is unavailable.', code: 'AI_BILLING_AUTH_STORE_UNAVAILABLE' }, 503) };
  const session = await sessions.get(token);
  if (!session || !Number.isFinite(session.expiresAt) || session.expiresAt <= now()) return { response: json({ error: 'Sign in required.' }, 401) };
  const actor = users.find((user) => user?.id === session.userId && user.active === true);
  if (!actor) {
    await sessions.revoke(token);
    return { response: json({ error: 'Sign in required.' }, 401) };
  }
  const storedRoles = await stores.readStore('roles');
  const roles = storedRoles == null ? createDefaultRoles() : storedRoles;
  if (!Array.isArray(roles)) return { response: json({ error: 'Worker role store is unavailable.' }, 503) };
  const role = roles.find((item) => item?.id === actor.roleId) || roles.find((item) => item?.name === actor.role);
  const canReadBilling = Boolean(actor.isOwner) || (role?.canEdit === true && Array.isArray(role.modules)
    && (role.modules.includes('Settings') || role.modules.includes('Invoices')));
  return { actor, canReadBilling };
}

/** Tenant-bound AI billing reads and owner-only compensating refunds. */
export async function handleAiBillingRoute(request, { sessions, stores, billing, now = () => Date.now() } = {}) {
  const url = new URL(request.url);
  const knownPath = url.pathname === '/api/billing/entitlements'
    || url.pathname === '/api/billing/ai-ledger'
    || url.pathname === '/api/ai/usage'
    || url.pathname === '/api/billing/ai-ledger/refund';
  if (!knownPath) return null;
  const isEntitlements = url.pathname === '/api/billing/entitlements' && request.method === 'GET';
  const isLedger = url.pathname === '/api/billing/ai-ledger';
  const isUsage = url.pathname === '/api/ai/usage' && request.method === 'GET';
  const isRefund = url.pathname === '/api/billing/ai-ledger/refund' && request.method === 'POST';
  if (!isEntitlements && !isLedger && !isUsage && !isRefund) {
    return json({ error: 'Method not allowed for this Worker AI billing route.', code: 'METHOD_NOT_ALLOWED' }, 405);
  }
  if (!originAllowed(request, url)) return json({ error: 'Origin is not allowed.' }, 403);
  if (!sessions || !stores || !billing || typeof billing.getAiCreditSnapshot !== 'function'
    || typeof billing.listLedger !== 'function' || typeof billing.refundGeneration !== 'function') {
    return json({ error: 'Worker AI billing is not configured.', code: 'AI_BILLING_NOT_CONFIGURED' }, 503);
  }
  let auth;
  try { auth = await authenticate(request, sessions, stores, now); }
  catch { return json({ error: 'AI billing access could not be verified.' }, 503); }
  if (auth.response) return auth.response;
  if (!auth.canReadBilling) return json({ error: 'Your role cannot view billing information.' }, 403);

  if (isRefund) {
    if (!auth.actor.isOwner) return json({ error: 'Only the workspace owner can issue an AI credit refund.' }, 403);
    const parsed = await readJson(request);
    if (parsed.error) return json({ error: parsed.error }, parsed.status);
    const generationId = typeof parsed.value.generationId === 'string' ? parsed.value.generationId.trim().toLowerCase() : '';
    const reason = typeof parsed.value.reason === 'string' ? parsed.value.reason.trim() : '';
    const idempotencyKey = String(request.headers.get('idempotency-key') || '').trim();
    if (!UUID_PATTERN.test(generationId) || reason.length < 3 || reason.length > 300
      || idempotencyKey !== 'ai-generation-refund:' + generationId) {
      return json({ error: 'A valid generation ID, reason and matching idempotency key are required.' }, 400);
    }
    try {
      const result = await billing.refundGeneration({ generationId, actorId: auth.actor.id, reason });
      return json({ ok: true, duplicate: result.duplicate === true, entry: result.entry });
    } catch {
      return json({ error: 'AI generation refund could not be confirmed.' }, 503);
    }
  }

  if (isLedger && request.method !== 'GET') return json({ error: 'AI ledger mutations are not supported by this route.' , code: 'AI_LEDGER_MUTATION_NOT_READY' }, 501);
  if (isLedger && !auth.actor.isOwner) return json({ error: 'Only the workspace owner can view AI credit ledger entries.' }, 403);

  const month = new Date(now()).toISOString().slice(0, 7);
  try {
    const [snapshot, ledger] = await Promise.all([
      billing.getAiCreditSnapshot({ month }),
      billing.listLedger({ limit: isLedger ? Math.max(1, Math.min(100, Number(url.searchParams.get('limit')) || 50)) : 100 }),
    ]);
    if (!snapshot || snapshot.source !== 'durable' || !snapshot.snapshotId || !snapshot.planId || !snapshot.planVersion) {
      return json({ error: 'A durable plan-versioned AI entitlement snapshot is unavailable.', code: 'AI_ENTITLEMENT_SNAPSHOT_UNAVAILABLE' }, 503);
    }
    const usage = ledger.summary?.usageByMonth?.[month] || { creditsUsed: 0, byTask: {}, updatedAt: null };
    if (isLedger) return json({ entries: ledger.entries, summary: ledger.summary, totalEntries: ledger.totalEntries });
    if (isUsage) return json({ month, ...usage, unit: 'successful_generation' });
    const includedBalance = ledger.summary?.balanceByBucket?.included;
    if (snapshot.includedCredits !== null && !Number.isSafeInteger(includedBalance)) {
      return json({ error: 'Durable included-credit balance could not be reconciled.', code: 'AI_CREDIT_BALANCE_UNAVAILABLE' }, 503);
    }
    return json({
      plan: { id: snapshot.planId, version: snapshot.planVersion },
      aiCredits: {
        month, used: usage.creditsUsed,
        limit: snapshot.includedCredits,
        remaining: snapshot.includedCredits == null ? null : Math.max(0, includedBalance),
        byTask: usage.byTask, updatedAt: usage.updatedAt,
        enforcementEnabled: snapshot.enforcementEnabled,
      },
      entitlementSnapshot: { id: snapshot.snapshotId, effectiveAt: snapshot.effectiveAt },
    });
  } catch { return json({ error: 'Durable AI billing information could not be loaded.' }, 503); }
}
