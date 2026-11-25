import { getAiUsageMonth, normalizeAiMonthlyUsage } from '../server/aiCreditUsage.js';
import { getAiCreditLedgerBalances } from '../server/aiCreditLedger.js';
import { resolveWorkspaceEntitlements } from '../server/entitlementService.js';

function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

function cookieValue(request) {
  const item = String(request.headers.get('cookie') || '').split(';').map((part) => part.trim()).find((part) => part.startsWith('recruitos_session='));
  if (!item) return '';
  try { return decodeURIComponent(item.slice('recruitos_session='.length)); } catch { return ''; }
}

async function readJson(request) {
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > 16_384) return { error: 'Request is too large.', status: 413 };
  try {
    const value = raw ? JSON.parse(raw) : {};
    if (!value || typeof value !== 'object' || Array.isArray(value)) return { error: 'JSON body must be an object.', status: 400 };
    return { value };
  } catch { return { error: 'Invalid JSON.', status: 400 }; }
}

async function persistAudit(stores, actor, generationId, task, now) {
  const current = await stores.readStore('audit-events') ?? [];
  if (!Array.isArray(current)) throw new Error('RecruitOS audit store is unavailable.');
  const event = {
    id: globalThis.crypto.randomUUID(),
    actorId: actor.id,
    actorName: actor.name || 'Workspace user',
    action: 'generated',
    entityType: 'AI draft',
    entityId: task,
    changedFields: ['task', 'local_only', 'ai_credit'],
    details: { generationId, provider: 'local-ollama' },
    at: new Date(now()).toISOString(),
  };
  await stores.writeStore('audit-events', [...current, event]);
}

/** Record a successful browser-local Ollama generation without routing prompts through the API host. */
export async function handleAiUsageRoute(request, { sessions, stores, now = () => Date.now() }) {
  const url = new URL(request.url);
  if (url.pathname !== '/api/ai/usage') return null;
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  const origin = request.headers.get('origin');
  if (origin) {
    try { if (new URL(origin).origin !== url.origin) return json({ error: 'Origin is not allowed.' }, 403); }
    catch { return json({ error: 'Origin is not allowed.' }, 403); }
  }

  const token = cookieValue(request);
  if (!token) return json({ error: 'Sign in required.' }, 401);
  let users, session;
  try {
    users = await stores.readStore('users');
    if (users == null) return null;
    if (!Array.isArray(users)) return json({ error: 'Workspace user store is unavailable.' }, 503);
    session = await sessions.get(token);
  } catch { return json({ error: 'AI usage could not be authenticated.' }, 503); }
  if (!session || !Number.isFinite(session.expiresAt) || session.expiresAt <= now()) return json({ error: 'Sign in required.' }, 401);
  const actor = users.find((user) => user.id === session.userId && user.active === true);
  if (!actor) {
    try { await sessions.revoke(token); } catch {}
    return json({ error: 'Sign in required.' }, 401);
  }

  let roles, settings;
  try {
    [roles, settings] = await Promise.all([stores.readStore('roles'), stores.readStore('settings')]);
  } catch { return json({ error: 'AI permissions could not be verified.' }, 503); }
  const role = Array.isArray(roles) ? roles.find((item) => item.id === actor.roleId) : null;
  const modules = Array.isArray(role?.modules) ? role.modules : [];
  if (actor.isOwner !== true && !modules.includes('AI Assistant')) return json({ error: 'Ask the workspace owner to enable AI Assistant for your role.' }, 403);

  const parsed = await readJson(request);
  if (parsed.error) return json({ error: parsed.error }, parsed.status);
  const task = String(parsed.value.task || '');
  const generationId = String(parsed.value.generationId || '');
  if (!['match', 'jd', 'cv', 'email'].includes(task) || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(generationId)) {
    return json({ error: 'AI usage details are invalid.' }, 400);
  }

  try {
    const saved = settings && typeof settings === 'object' && !Array.isArray(settings) ? settings : {};
    const billing = saved.billing || {};
    const { entitlements } = resolveWorkspaceEntitlements(saved, new Date(now()));
    const month = getAiUsageMonth(new Date(now()));
    const priorUsage = normalizeAiMonthlyUsage(billing, month).creditsUsed;
    const includedCredits = Number.isInteger(entitlements.includedAiCredits) ? Math.max(0, entitlements.includedAiCredits) : 0;
    const result = await stores.recordAiCreditUsage({
      month, task, generationId, includedCredits,
      priorUsageCredits: priorUsage,
      enforcementEnabled: billing.enforcementEnabled === true,
    });
    if (result.blocked) return json({ error: 'Monthly AI credits exhausted for this plan.', code: 'AI_CREDITS_EXHAUSTED' }, 429);
    if (!result.entry) return json({ error: 'AI credit usage could not be recorded.' }, 503);
    if (!result.duplicate) await persistAudit(stores, actor, generationId, task, now).catch(() => {});
    const ledger = await stores.readAiCreditLedger();
    return json({
      ok: true,
      duplicate: result.duplicate === true,
      entry: result.entry,
      summary: getAiCreditLedgerBalances(ledger, { month, at: new Date(now()) }),
      generatedAt: new Date(now()).toISOString(),
    }, result.duplicate ? 200 : 201);
  } catch {
    return json({ error: 'AI credit usage could not be saved. The generated draft was not retained.' }, 503);
  }
}
