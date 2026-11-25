import {
  countActiveJobs, getFeatureAccess, getLimitStatus, getPublicDraftPlans, resolveWorkspaceEntitlements,
} from '../server/entitlementService.js';
import { getAiCreditLedgerBalances } from '../server/aiCreditLedger.js';
import { startTrial, subscriptionSummary, switchToFree } from '../server/subscriptionLifecycle.js';

let subscriptionQueue = Promise.resolve();

function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

function cookieValue(request, name) {
  const cookies = String(request.headers.get('cookie') || '').split(';');
  const item = cookies.map((part) => part.trim()).find((part) => part.startsWith(`${name}=`));
  if (!item) return '';
  try { return decodeURIComponent(item.slice(name.length + 1)); } catch { return ''; }
}

async function readJson(request) {
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > 16_384) return { error: 'Request is too large.', status: 413 };
  try { return { value: raw ? JSON.parse(raw) : {} }; } catch { return { error: 'Invalid JSON.', status: 400 }; }
}

function auditEvent(actor, action, entityType, entityId, changedFields) {
  return {
    id: globalThis.crypto.randomUUID(), actorId: actor.id, actorName: actor.name || 'Workspace owner',
    action, entityType, entityId: String(entityId || ''), changedFields,
    at: new Date().toISOString(),
  };
}

async function persistAudit(stores, event) {
  const current = await stores.readStore('audit-events') ?? [];
  if (!Array.isArray(current)) throw new Error('RecruitOS audit store is unavailable.');
  await stores.writeStore('audit-events', [...current, event]);
}

async function authenticate(request, sessions, stores, now) {
  const token = cookieValue(request, 'recruitos_session');
  if (!token) return { response: json({ error: 'Sign in required.' }, 401) };
  const users = await stores.readStore('users');
  if (users == null) return { fallback: true };
  if (!Array.isArray(users)) return { response: json({ error: 'Workspace user store is unavailable.' }, 503) };
  const session = await sessions.get(token);
  if (!session || !Number.isFinite(session.expiresAt) || session.expiresAt <= now()) return { response: json({ error: 'Sign in required.' }, 401) };
  const actor = users.find((user) => user.id === session.userId && user.active === true);
  if (!actor) {
    await sessions.revoke(token);
    return { response: json({ error: 'Sign in required.' }, 401) };
  }
  return { actor, users };
}

function monthlyAiUsageFromLedger(ledger, month) {
  const entries = ledger.filter((entry) => entry.type === 'usage' && entry.month === month);
  const byTask = {};
  for (const entry of entries) {
    const task = entry.task || 'other';
    byTask[task] = (byTask[task] || 0) + Math.abs(Number(entry.creditsDelta) || 0);
  }
  return {
    creditsUsed: entries.reduce((sum, entry) => sum + Math.abs(Number(entry.creditsDelta) || 0), 0),
    byTask,
    updatedAt: entries.at(-1)?.createdAt || null,
  };
}

async function expireTrialIfNeeded(saved, actor, stores, now) {
  const billing = saved.billing || {};
  if (!billing.subscription) return { saved, billing, subscription: { status: 'free', planId: billing.planId || 'free', trialUsed: false, daysRemaining: 0, trialExpired: false } };
  const summary = subscriptionSummary(billing.subscription, new Date(now()));
  if (summary.trialExpired) {
    saved.billing = { ...billing, subscription: summary, planId: 'free' };
    await stores.writeStore('settings', saved);
    await persistAudit(stores, auditEvent(actor, 'expired', 'Subscription', 'workspace', ['status', 'planId']));
  }
  return { saved, billing: saved.billing || billing, subscription: summary };
}

/** Worker-native read/limited-write billing routes; payment gateway actions stay on the legacy API. */
export async function handleBillingReadRoute(request, {
  sessions, stores, now = () => Date.now(), checkoutAvailable = false, checkoutMode = 'unavailable',
}) {
  const url = new URL(request.url);
  const isEntitlements = url.pathname === '/api/billing/entitlements' && request.method === 'GET';
  const isSubscription = url.pathname === '/api/billing/subscription';
  const isAiLedgerPath = url.pathname === '/api/billing/ai-ledger';
  const isAiLedgerRead = isAiLedgerPath && request.method === 'GET';
  const isAiLedgerAdjustment = isAiLedgerPath && request.method === 'POST';
  if (!isEntitlements && !isSubscription && !isAiLedgerPath) return null;

  const origin = request.headers.get('origin');
  if (origin) {
    try { if (new URL(origin).origin !== url.origin) return json({ error: 'Origin is not allowed.' }, 403); }
    catch { return json({ error: 'Origin is not allowed.' }, 403); }
  }

  let auth;
  try { auth = await authenticate(request, sessions, stores, now); }
  catch { return json({ error: 'Billing access could not be verified. Try again.' }, 503); }
  if (auth.fallback) return null;
  if (auth.response) return auth.response;
  const { actor, users } = auth;

  if (isEntitlements) {
    try {
      const savedSettings = await stores.readStore('settings') ?? {};
      const savedWorkspace = await stores.readStore('workspace') ?? {};
      const expired = await expireTrialIfNeeded(savedSettings, actor, stores, now);
      const { plan, entitlements, planCatalogueVersion, isDraftCatalogue } = resolveWorkspaceEntitlements(expired.saved, new Date(now()));
      const month = new Date(now()).toISOString().slice(0, 7);
      const ledger = await stores.readAiCreditLedger();
      const aiUsage = monthlyAiUsageFromLedger(ledger, month);
      const usage = {
        seats: users.filter((user) => user.active === true).length,
        activeJobs: countActiveJobs(savedWorkspace.requirements || []),
        storageBytes: null,
        aiCredits: aiUsage.creditsUsed,
      };
      const enforcementEnabled = expired.saved.billing?.enforcementEnabled === true;
      const aiCreditLimit = entitlements.includedAiCredits;
      const aiCreditsRemaining = aiCreditLimit == null ? null : Math.max(0, Number(aiCreditLimit) - aiUsage.creditsUsed);
      const aiLedgerSummary = getAiCreditLedgerBalances(ledger, { month, at: new Date(now()) });
      return json({
        plan: { id: plan.id, name: plan.name, status: plan.status },
        subscription: expired.subscription,
        entitlements,
        access: getFeatureAccess(entitlements),
        limitStatus: getLimitStatus(entitlements, usage),
        usage,
        aiCredits: { month, used: aiUsage.creditsUsed, limit: aiCreditLimit, remaining: aiCreditsRemaining, byTask: aiUsage.byTask, updatedAt: aiUsage.updatedAt, unit: 'successful_generation', ledger: aiLedgerSummary },
        catalogue: { version: planCatalogueVersion, draft: isDraftCatalogue, publicPlans: getPublicDraftPlans() },
        enforcement: { enabled: enforcementEnabled, activeJobs: enforcementEnabled, reason: enforcementEnabled ? 'Workspace SaaS enforcement is enabled.' : 'Draft SaaS entitlements are informational; current workspace features are not blocked.' },
      });
    } catch {
      return json({ error: 'Workspace billing entitlements could not be loaded. Try again.' }, 503);
    }
  }

  if (isAiLedgerRead) {
    if (!actor.isOwner) return json({ error: 'Only the workspace owner can view AI credit ledger entries.' }, 403);
    try {
      const ledger = await stores.readAiCreditLedger();
      const limit = Math.max(1, Math.min(100, Number(url.searchParams.get('limit')) || 50));
      const entries = [...ledger].reverse().slice(0, limit);
      const month = new Date(now()).toISOString().slice(0, 7);
      return json({ entries, summary: getAiCreditLedgerBalances(ledger, { month, at: new Date(now()) }), totalEntries: ledger.length });
    } catch { return json({ error: 'AI credit ledger could not be loaded. Try again.' }, 503); }
  }

  if (isAiLedgerAdjustment) {
    if (!actor.isOwner) return json({ error: 'Only the workspace owner can adjust AI credit ledger entries.' }, 403);
    const parsed = await readJson(request);
    if (parsed.error) return json({ error: parsed.error }, parsed.status);
    const input = parsed.value;
    if (!input || typeof input !== 'object' || Array.isArray(input)) return json({ error: 'JSON body must be an object.' }, 400);
    const creditsDelta = Number(input.creditsDelta);
    const reason = String(input.reason || '').trim();
    const requestedKey = String(input.idempotencyKey || '').trim();
    const idempotencyKey = (requestedKey || globalThis.crypto.randomUUID()).slice(0, 110);
    if (!Number.isInteger(creditsDelta) || creditsDelta === 0 || Math.abs(creditsDelta) > 10_000 || reason.length < 3 || reason.length > 300) {
      return json({ error: 'Enter a whole-number adjustment between -10,000 and 10,000 and a reason between 3 and 300 characters.' }, 400);
    }
    try {
      const result = await stores.adjustAiCreditLedger({
        creditsDelta, reason, actorId: actor.id, idempotencyKey: 'admin-adjustment:' + idempotencyKey,
      });
      const ledger = await stores.readAiCreditLedger();
      if (!result.duplicate) {
        await persistAudit(stores, auditEvent(actor, 'adjusted', 'AI credit ledger', result.entry.id, ['creditsDelta', 'reason']));
      }
      const month = new Date(now()).toISOString().slice(0, 7);
      return json({
        ok: true,
        duplicate: result.duplicate,
        entry: result.entry,
        summary: getAiCreditLedgerBalances(ledger, { month, at: new Date(now()) }),
      }, result.duplicate ? 200 : 201);
    } catch {
      return json({ error: 'AI credit adjustment could not be saved. Try again.' }, 503);
    }
  }

  if (isAiLedgerPath) return json({ error: 'Method not allowed.' }, 405);

  if (!actor.isOwner) return json({ error: 'Only the workspace owner can manage the subscription.' }, 403);
  if (request.method === 'GET') {
    try {
      const saved = await stores.readStore('settings') ?? {};
      const billing = saved.billing || {};
      const expired = await expireTrialIfNeeded(saved, actor, stores, now);
      const { plan, entitlements } = resolveWorkspaceEntitlements(expired.saved, new Date(now()));
      return json({
        subscription: expired.subscription,
        plan: { id: plan.id, name: plan.name },
        entitlements,
        publicPlans: getPublicDraftPlans(),
        checkoutAvailable: checkoutAvailable === true,
        checkoutMode: checkoutAvailable === true ? checkoutMode : 'unavailable',
        billingInvoices: billing.invoices || [],
        trialPolicy: { days: 14, noCardRequired: true, automaticDowngrade: 'free', autoCharge: false },
      });
    } catch { return json({ error: 'Subscription details could not be loaded. Try again.' }, 503); }
  }

  if (request.method === 'POST') {
    const parsed = await readJson(request);
    if (parsed.error) return json({ error: parsed.error }, parsed.status);
    const action = String(parsed.value.action || '');
    if (!['start_trial', 'switch_to_free', 'change_plan'].includes(action)) return null;
    const operation = subscriptionQueue.then(async () => {
      const saved = await stores.readStore('settings') ?? {};
      const billing = saved.billing || {};
      const current = billing.subscription || { status: 'free', planId: billing.planId || 'free', trialUsed: false };
      if (action === 'start_trial') {
        const result = startTrial(current, String(parsed.value.planId || 'growth'), new Date(now()));
        if (!result.ok) return { status: 409, body: result };
        saved.billing = { ...billing, subscription: result.subscription, planId: result.subscription.planId };
        await stores.writeStore('settings', saved);
        await persistAudit(stores, auditEvent(actor, 'started', 'Subscription trial', result.subscription.planId, ['status', 'planId', 'trialStartedAt', 'trialEndsAt']));
        const { plan, entitlements } = resolveWorkspaceEntitlements(saved, new Date(now()));
        return { status: 201, body: { ok: true, subscription: subscriptionSummary(result.subscription, new Date(now())), plan: { id: plan.id, name: plan.name }, entitlements } };
      }
      if (action === 'switch_to_free' || (action === 'change_plan' && String(parsed.value.planId || '') === 'free')) {
        const updated = switchToFree(current, new Date(now()));
        saved.billing = { ...billing, subscription: updated, planId: 'free' };
        await stores.writeStore('settings', saved);
        await persistAudit(stores, auditEvent(actor, 'changed', 'Subscription', 'workspace', ['status', 'planId']));
        return { status: 200, body: { ok: true, subscription: updated, plan: { id: 'free', name: 'Free' } } };
      }
      return { status: 409, body: { error: 'Paid plan activation requires a verified Cashfree checkout. Start checkout first.', code: 'CHECKOUT_REQUIRED' } };
    });
    subscriptionQueue = operation.catch(() => {});
    try {
      const result = await operation;
      return json(result.body, result.status);
    } catch { return json({ error: 'Subscription could not be updated. Try again.' }, 503); }
  }

  return json({ error: 'Method not allowed.' }, 405);
}
