import { countActiveJobs, getFeatureAccess, getLimitStatus, getPublicDraftPlans, resolveWorkspaceEntitlements } from '../server/entitlementService.js';
import { getAiCreditLedgerBalances, normalizeAiCreditLedger } from '../server/aiCreditLedger.js';
import { getAiUsageMonth } from '../server/aiCreditUsage.js';
import { startTrial, subscriptionSummary } from '../server/subscriptionLifecycle.js';
import { readJsonObject } from './readJsonBody.js';

const ENTITLEMENTS_PATH = '/api/billing/entitlements';
const SUBSCRIPTION_PATH = '/api/billing/subscription';
const AI_LEDGER_PATH = '/api/billing/ai-ledger';
const MAX_ADJUSTMENT_BODY_BYTES = 16_000;

function json(body, status = 200, headers = {}) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}

function cookieValue(request, name) {
  const cookies = String(request.headers.get('cookie') || '').split(';');
  const item = cookies.map((part) => part.trim()).find((part) => part.startsWith(name + '='));
  if (!item) return '';
  try { return decodeURIComponent(item.slice(name.length + 1)); } catch { return ''; }
}

function expiredCookie() {
  return 'recruitos_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0; Secure';
}

function monthlyAiUsageFromLedger(ledger, month) {
  const entries = ledger.filter((entry) => entry.month === month && entry.type === 'usage');
  const creditsUsed = entries.reduce((sum, entry) => sum + Math.abs(entry.creditsDelta), 0);
  const byTask = entries.reduce((result, entry) => {
    const task = entry.task || 'other';
    result[task] = (result[task] || 0) + Math.abs(entry.creditsDelta);
    return result;
  }, {});
  return { month, creditsUsed, byTask, updatedAt: entries.at(-1)?.createdAt || null };
}

async function authenticate(request, { sessions, stores, now, ownerOnly = false }) {
  const token = cookieValue(request, 'recruitos_session');
  if (!token) return { response: json({ error: 'Sign in required.' }, 401) };
  const session = await sessions.get(token);
  if (!session || !Number.isFinite(session.expiresAt) || session.expiresAt <= now()) {
    return { response: json({ error: 'Sign in required.' }, 401, { 'Set-Cookie': expiredCookie() }) };
  }
  const users = await stores.readStore('users');
  if (!Array.isArray(users)) return { response: json({ error: 'Workspace user store is unavailable.' }, 503) };
  const actor = users.find((user) => user?.id === session.userId && user.active === true);
  if (!actor) {
    await sessions.revoke(token);
    return { response: json({ error: 'Sign in required.' }, 401, { 'Set-Cookie': expiredCookie() }) };
  }
  if (ownerOnly && !(actor.isOwner === true || actor.isOwner === 'true')) {
    return { response: json({ error: 'Only the workspace owner can manage billing.' }, 403) };
  }
  return { actor, users };
}

/**
 * Read-only Worker parity for billing summary routes. Trial expiry is reflected
 * in the computed summary but never persisted from a GET request.
 */
export async function handleBillingReadRoute(request, { sessions, stores, aiCredits, provider, cryptoImpl = globalThis.crypto, now = () => Date.now() } = {}) {
  const url = new URL(request.url);
  const origin = request.headers.get('origin');
  if (origin) {
    try {
      if (new URL(origin).origin !== url.origin) return json({ error: 'Origin is not allowed.' }, 403);
    } catch {
      return json({ error: 'Origin is not allowed.' }, 403);
    }
  }

  const knownPath = [ENTITLEMENTS_PATH, SUBSCRIPTION_PATH, AI_LEDGER_PATH].includes(url.pathname);
  if (!knownPath) return json({ error: 'Not found.' }, 404);
  const adjustmentRequest = url.pathname === AI_LEDGER_PATH && request.method === 'POST';
  const subscriptionMutationRequest = url.pathname === SUBSCRIPTION_PATH && request.method === 'POST';
  if (request.method !== 'GET' && !adjustmentRequest && !subscriptionMutationRequest) return json({ error: 'Method not allowed.' }, 405);
  if ((adjustmentRequest || subscriptionMutationRequest) && !origin) return json({ error: 'Origin is not allowed.' }, 403);
  if ((adjustmentRequest || subscriptionMutationRequest) && !/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '')) {
    return json({ error: 'Content-Type must be application/json.' }, 415);
  }

  const ownerOnly = url.pathname !== ENTITLEMENTS_PATH;
  try {
    const auth = await authenticate(request, { sessions, stores, now, ownerOnly });
    if (auth.response) return auth.response;

    if (subscriptionMutationRequest) {
      const parsed = await readJsonObject(request, MAX_ADJUSTMENT_BODY_BYTES);
      if (parsed.error) return json({ error: parsed.error }, parsed.status);
      const input = parsed.value;
      if (Object.keys(input).some((key) => !['action', 'planId'].includes(key))) {
        return json({ error: 'Unsupported subscription mutation fields.' }, 400);
      }
      const action = typeof input.action === 'string' ? input.action.trim() : '';
      const settings = await stores.readStore('settings') ?? {};
      const billing = settings.billing || {};
      const current = billing.subscription || { status: 'free', planId: billing.planId || 'free', trialUsed: false };
      let mutation;
      if (action === 'start_trial') {
        const planId = typeof input.planId === 'string' && input.planId.trim() ? input.planId.trim() : 'growth';
        const trial = startTrial(current, planId, new Date(now()));
        if (!trial.ok) return json(trial, 409);
        mutation = { action: 'start_trial', planId, status: 201, auditAction: 'started', entityType: 'Subscription trial', entityId: planId, changedFields: ['status', 'planId', 'trialStartedAt', 'trialEndsAt'] };
      } else if (action === 'switch_to_free' || (action === 'change_plan' && input.planId === 'free')) {
        mutation = { action: 'switch_to_free', planId: null, status: 200, auditAction: 'changed', entityType: 'Subscription', entityId: 'workspace', changedFields: ['status', 'planId'] };
      } else if (action === 'start_checkout') {
        return json({ error: 'Paid checkout must use the Cashfree sandbox checkout route.', code: 'CASHFREE_CHECKOUT_ROUTE_REQUIRED', checkoutRoute: '/api/billing/cashfree/checkout' }, 409);
      } else if (action === 'verify_checkout' || action === 'change_plan') {
        return json({ error: 'Paid plan activation requires a verified Cashfree payment.', code: 'CHECKOUT_REQUIRED' }, 409);
      } else {
        return json({ error: 'Unsupported subscription action.' }, 400);
      }
      if (typeof cryptoImpl?.randomUUID !== 'function') {
        return json({ error: 'Subscription audit event creation is unavailable.', code: 'SUBSCRIPTION_AUDIT_UNAVAILABLE' }, 503);
      }
      const at = new Date(now()).toISOString();
      const auditEvent = {
        id: cryptoImpl.randomUUID(),
        actorId: auth.actor.id,
        actorName: String(auth.actor.name || auth.actor.email || 'Workspace owner').slice(0, 100),
        action: mutation.auditAction,
        entityType: mutation.entityType,
        entityId: mutation.entityId,
        changedFields: mutation.changedFields,
        at,
      };
      try {
        if (typeof stores.updateSubscriptionWithAudit !== 'function') {
          return json({ error: 'Atomic owner-authorized subscription persistence is not configured.', code: 'SUBSCRIPTION_PERSISTENCE_UNAVAILABLE' }, 503);
        }
        const saved = await stores.updateSubscriptionWithAudit(mutation.action, mutation.planId, auditEvent);
        if (!saved.saved) {
          const code = saved.reason === 'trial_already_used' ? 'TRIAL_ALREADY_USED' : 'SUBSCRIPTION_CONFLICT';
          return json({ ok: false, error: 'Subscription could not be updated because its current state changed.', code }, 409);
        }
        const updatedSettings = {
          ...settings,
          billing: { ...billing, subscription: saved.subscription, planId: saved.subscription.planId },
        };
        if (mutation.action === 'start_trial') {
          const { plan, entitlements } = resolveWorkspaceEntitlements(updatedSettings, new Date(now()));
          return json({
            ok: true,
            subscription: subscriptionSummary(saved.subscription, new Date(now())),
            plan: { id: plan.id, name: plan.name },
            entitlements,
          }, 201);
        }
        return json({ ok: true, subscription: saved.subscription, plan: { id: 'free', name: 'Free' } });
      } catch (error) {
        const status = [400, 401, 403, 404, 409].includes(Number(error?.status)) ? Number(error.status) : 503;
        return json({ error: 'Subscription could not be updated.', code: 'SUBSCRIPTION_UPDATE_UNAVAILABLE' }, status);
      }
    }

    if (subscriptionMutationRequest) {
      const parsed = await readJsonObject(request, MAX_ADJUSTMENT_BODY_BYTES);
      if (parsed.error) return json({ error: parsed.error }, parsed.status);
      const input = parsed.value;
      if (Object.keys(input).some((key) => !['action', 'planId'].includes(key))) return json({ error: 'Unsupported subscription mutation fields.' }, 400);
      const action = typeof input.action === 'string' ? input.action.trim() : '';
      const settings = await stores.readStore('settings') ?? {};
      const billing = settings.billing || {};
      const current = billing.subscription || { status: 'free', planId: billing.planId || 'free', trialUsed: false };
      let mutation;
      if (action === 'start_trial') {
        const planId = typeof input.planId === 'string' && input.planId.trim() ? input.planId.trim() : 'growth';
        const trial = startTrial(current, planId, new Date(now()));
        if (!trial.ok) return json(trial, 409);
        mutation = { action: 'start_trial', planId, status: 201, auditAction: 'started', entityType: 'Subscription trial', entityId: planId, changedFields: ['status', 'planId', 'trialStartedAt', 'trialEndsAt'] };
      } else if (action === 'switch_to_free' || (action === 'change_plan' && input.planId === 'free')) {
        mutation = { action: 'switch_to_free', planId: null, status: 200, auditAction: 'changed', entityType: 'Subscription', entityId: 'workspace', changedFields: ['status', 'planId'] };
      } else if (action === 'start_checkout') {
        return json({ error: 'Paid checkout must use the Cashfree sandbox checkout route.', code: 'CASHFREE_CHECKOUT_ROUTE_REQUIRED', checkoutRoute: '/api/billing/cashfree/checkout' }, 409);
      } else if (action === 'verify_checkout' || action === 'change_plan') {
        return json({ error: 'Paid plan activation requires a verified Cashfree payment.', code: 'CHECKOUT_REQUIRED' }, 409);
      } else return json({ error: 'Unsupported subscription action.' }, 400);
      if (typeof cryptoImpl?.randomUUID !== 'function') return json({ error: 'Subscription audit event creation is unavailable.', code: 'SUBSCRIPTION_AUDIT_UNAVAILABLE' }, 503);
      const at = new Date(now()).toISOString();
      const auditEvent = {
        id: cryptoImpl.randomUUID(), actorId: auth.actor.id,
        actorName: String(auth.actor.name || auth.actor.email || 'Workspace owner').slice(0, 100),
        action: mutation.auditAction, entityType: mutation.entityType, entityId: mutation.entityId,
        changedFields: mutation.changedFields, at,
      };
      try {
        if (typeof stores.updateSubscriptionWithAudit !== 'function') return json({ error: 'Atomic owner-authorized subscription persistence is not configured.', code: 'SUBSCRIPTION_PERSISTENCE_UNAVAILABLE' }, 503);
        const saved = await stores.updateSubscriptionWithAudit(mutation.action, mutation.planId, auditEvent);
        if (!saved.saved) {
          const code = saved.reason === 'trial_already_used' ? 'TRIAL_ALREADY_USED' : 'SUBSCRIPTION_CONFLICT';
          return json({ ok: false, error: 'Subscription could not be updated because its current state changed.', code }, 409);
        }
        const updatedSettings = { ...settings, billing: { ...billing, subscription: saved.subscription, planId: saved.subscription.planId } };
        if (mutation.action === 'start_trial') {
          const { plan, entitlements } = resolveWorkspaceEntitlements(updatedSettings, new Date(now()));
          return json({ ok: true, subscription: subscriptionSummary(saved.subscription, new Date(now())), plan: { id: plan.id, name: plan.name }, entitlements }, 201);
        }
        return json({ ok: true, subscription: saved.subscription, plan: { id: 'free', name: 'Free' } });
      } catch (error) {
        const status = [400, 401, 403, 404, 409].includes(Number(error?.status)) ? Number(error.status) : 503;
        return json({ error: 'Subscription could not be updated.', code: 'SUBSCRIPTION_UPDATE_UNAVAILABLE' }, status);
      }
    }

    if (url.pathname === AI_LEDGER_PATH && adjustmentRequest) {
      const parsed = await readJsonObject(request, MAX_ADJUSTMENT_BODY_BYTES);
      if (parsed.error) return json({ error: parsed.error }, parsed.status);
      const input = parsed.value;
      if (Object.keys(input).some((key) => !['creditsDelta', 'reason', 'idempotencyKey'].includes(key))) return json({ error: 'Unsupported AI credit adjustment fields.' }, 400);
      const creditsDelta = typeof input.creditsDelta === 'number' || typeof input.creditsDelta === 'string' ? Number(input.creditsDelta) : NaN;
      const reason = typeof input.reason === 'string' ? input.reason.trim() : '';
      const idempotencyKey = typeof input.idempotencyKey === 'string' ? input.idempotencyKey.trim() : '';
      if (!Number.isSafeInteger(creditsDelta) || creditsDelta === 0 || Math.abs(creditsDelta) > 10_000
        || reason.length < 3 || reason.length > 300 || /[\u0000-\u001f\u007f]/.test(reason)
        || !/^[A-Za-z0-9._:-]{8,100}$/.test(idempotencyKey)) return json({ error: 'AI credit adjustment details are invalid.' }, 400);
      if (typeof aiCredits?.adjustLedger !== 'function') return json({ error: 'Atomic owner-authorized AI credit adjustment is not configured.' }, 503);
      try {
        const result = await aiCredits.adjustLedger({ creditsDelta, reason, actorId: auth.actor.id, idempotencyKey: 'admin-adjustment:' + idempotencyKey });
        return json({ ok: true, duplicate: result.duplicate, entry: result.entry }, result.duplicate ? 200 : 201);
      } catch (error) {
        const status = [400, 401, 403, 404, 409].includes(Number(error?.status)) ? Number(error.status) : 503;
        return json({ error: 'AI credit adjustment could not be verified.', code: 'AI_CREDIT_ADJUSTMENT_UNAVAILABLE' }, status);
      }
    }

    if (url.pathname === AI_LEDGER_PATH) {
      const ledger = normalizeAiCreditLedger(await aiCredits.readLedger({ limit: 10_000 }));
      const limit = Math.max(1, Math.min(100, Number(url.searchParams.get('limit')) || 50));
      const entries = [...ledger].reverse().slice(0, limit);
      return json({
        entries,
        summary: getAiCreditLedgerBalances(ledger, { month: getAiUsageMonth(new Date(now())), at: new Date(now()) }),
        totalEntries: ledger.length,
      });
    }

    const settings = await stores.readStore('settings') ?? {};
    const billing = settings.billing || {};
    if (url.pathname === SUBSCRIPTION_PATH) {
      const current = billing.subscription || { status: 'free', planId: billing.planId || 'free', trialUsed: false };
      const subscription = subscriptionSummary(current, new Date(now()));
      const { plan, entitlements } = resolveWorkspaceEntitlements(settings, new Date(now()));
      return json({
        subscription,
        plan: { id: plan.id, name: plan.name },
        entitlements,
        publicPlans: getPublicDraftPlans(),
        checkoutAvailable: provider?.ready === true,
        checkoutMode: provider?.mode || null,
        billingInvoices: Array.isArray(billing.invoices) ? billing.invoices : [],
        trialPolicy: { days: 14, noCardRequired: true, automaticDowngrade: 'free', autoCharge: false },
      });
    }

    const workspace = await stores.readStore('workspace') ?? {};
    const { plan, entitlements, planCatalogueVersion, isDraftCatalogue, subscription } = resolveWorkspaceEntitlements(settings, new Date(now()));
    const month = getAiUsageMonth(new Date(now()));
    const ledger = normalizeAiCreditLedger(await aiCredits.readLedger({ limit: 10_000 }));
    const aiUsage = monthlyAiUsageFromLedger(ledger, month);
    const usage = {
      seats: auth.users.filter((user) => user.active === true).length,
      activeJobs: countActiveJobs(workspace.requirements || []),
      storageBytes: null,
      aiCredits: aiUsage.creditsUsed,
    };
    const enforcementEnabled = billing.enforcementEnabled === true;
    const aiCreditLimit = entitlements.includedAiCredits;
    const aiCreditsRemaining = aiCreditLimit == null ? null : Math.max(0, Number(aiCreditLimit) - aiUsage.creditsUsed);
    const aiLedgerSummary = getAiCreditLedgerBalances(ledger, { month, at: new Date(now()) });
    return json({
      plan: { id: plan.id, name: plan.name, status: plan.status },
      subscription: subscription || { status: 'free', planId: billing.planId || 'free', trialUsed: false, daysRemaining: 0, trialExpired: false },
      entitlements,
      access: getFeatureAccess(entitlements),
      limitStatus: getLimitStatus(entitlements, usage),
      usage,
      aiCredits: { month, used: aiUsage.creditsUsed, limit: aiCreditLimit, remaining: aiCreditsRemaining, byTask: aiUsage.byTask, updatedAt: aiUsage.updatedAt, unit: 'successful_generation', ledger: aiLedgerSummary },
      catalogue: { version: planCatalogueVersion, draft: isDraftCatalogue, publicPlans: getPublicDraftPlans() },
      enforcement: { enabled: enforcementEnabled, activeJobs: enforcementEnabled, reason: enforcementEnabled ? 'Workspace SaaS enforcement is enabled.' : 'Draft SaaS entitlements are informational; current workspace features are not blocked.' },
    });
  } catch {
    return json({ error: 'Billing data could not be verified. Try again later.' }, 503);
  }
}
