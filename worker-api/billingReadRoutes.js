import { countActiveJobs, getFeatureAccess, getLimitStatus, resolveWorkspaceEntitlements } from '../server/entitlementService.js';
import { getAiCreditLedgerBalances, normalizeAiCreditLedger } from '../server/aiCreditLedger.js';
import { getAiUsageMonth } from '../server/aiCreditUsage.js';
import { startTrial, subscriptionSummary } from '../server/subscriptionLifecycle.js';
import { resolveEntitlements } from '../server/billingPlans.js';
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


function projectionSubscriptionSummary(projection, now) {
  const current = projection.subscription;
  const summary = subscriptionSummary({
    status: current.status,
    planId: projection.plan.id,
    billingInterval: current.billingInterval,
    trialUsed: current.trialUsed,
    trialStartedAt: current.trialStartedAt,
    trialEndsAt: current.trialEndsAt,
    currentPeriodStart: current.currentPeriodStart,
    currentPeriodEnd: current.currentPeriodEnd,
    cancelledAt: current.cancelledAt,
  }, new Date(now));
  return {
    ...summary,
    planId: ['free', 'expired', 'cancelled'].includes(summary.status) ? 'free' : projection.plan.id,
    planVersionId: current.planVersionId,
    billingInterval: current.billingInterval,
    currentPeriodStart: current.currentPeriodStart,
    currentPeriodEnd: current.currentPeriodEnd,
    graceEndsAt: current.graceEndsAt,
    cancelAtPeriodEnd: current.cancelAtPeriodEnd,
    cancelledAt: current.cancelledAt,
    revision: current.revision,
  };
}

function projectionEntitlements(settings, plan) {
  const billing = settings.billing || {};
  const baseOverrides = billing.entitlementOverrides || settings.entitlementOverrides || {};
  const platformOverrides = billing.platformEntitlementOverrides || {};
  const overrides = {
    ...baseOverrides,
    ...platformOverrides,
    features: { ...(baseOverrides.features || {}), ...(platformOverrides.features || {}) },
  };
  return resolveEntitlements({
    id: plan.id,
    limits: plan.entitlements?.limits || {},
    features: plan.entitlements?.features || {},
    includedAiCredits: plan.includedAiCredits,
  }, overrides);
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
 * Worker billing parity. Expired trials are persisted through the tenant-locked
 * owner RPC so the settings snapshot and audit event commit atomically.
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
      let subscription;
      let plan;
      let entitlements;
      let responseSettings = settings;
      let responseBilling = billing;
      let databaseProjection = null;

      if (typeof stores.readBillingProjection === 'function') {
        try {
          if (typeof stores.reconcileSubscriptionExpiry !== 'function') {
            throw new Error('Subscription expiry reconciliation is not configured.');
          }
          const reconciliation = await stores.reconcileSubscriptionExpiry();
          if (!reconciliation || typeof reconciliation.changed !== 'boolean') {
            throw new Error('Subscription expiry reconciliation returned an invalid result.');
          }
          databaseProjection = await stores.readBillingProjection(auth.actor.id, 50);
          if (!databaseProjection || databaseProjection.available !== true
            || typeof databaseProjection.subscriptionAvailable !== 'boolean'
            || typeof databaseProjection.entitlementActive !== 'boolean') {
            throw new Error('Database billing projection is invalid.');
          }
        } catch {
          return json({
            error: 'Subscription state could not be verified from the billing database.',
            code: 'BILLING_SUBSCRIPTION_PROJECTION_UNAVAILABLE',
          }, 503);
        }
      }

      if (databaseProjection?.subscriptionAvailable) {
        if (!databaseProjection.subscription || !databaseProjection.plan) {
          return json({
            error: 'Subscription state could not be verified from the billing database.',
            code: 'BILLING_SUBSCRIPTION_PROJECTION_INVALID',
          }, 503);
        }
        subscription = projectionSubscriptionSummary(databaseProjection, now());
        responseSettings = {
          ...settings,
          billing: { ...billing, subscription, planId: subscription.planId },
        };
        responseBilling = responseSettings.billing;
        if (databaseProjection.entitlementActive) {
          plan = {
            id: databaseProjection.plan.id,
            name: databaseProjection.plan.name,
            status: databaseProjection.plan.status,
          };
          entitlements = projectionEntitlements(responseSettings, databaseProjection.plan);
        } else {
          const free = resolveWorkspaceEntitlements({
            ...responseSettings,
            billing: {
              ...responseBilling,
              planId: 'free',
              subscription: { status: 'free', planId: 'free', trialUsed: subscription.trialUsed },
            },
          }, new Date(now()));
          plan = free.plan;
          entitlements = free.entitlements;
        }
      } else {
        const current = billing.subscription || { status: 'free', planId: billing.planId || 'free', trialUsed: false };
        subscription = subscriptionSummary(current, new Date(now()));

        if (subscription.trialExpired && billing.subscription) {
          if (typeof cryptoImpl?.randomUUID !== 'function' || typeof stores.updateSubscriptionWithAudit !== 'function') {
            return json({
              error: 'Expired trial could not be persisted safely.',
              code: 'SUBSCRIPTION_EXPIRY_PERSISTENCE_UNAVAILABLE',
            }, 503);
          }
          const auditEvent = {
            id: cryptoImpl.randomUUID(),
            actorId: auth.actor.id,
            actorName: String(auth.actor.name || auth.actor.email || 'Workspace owner').slice(0, 100),
            action: 'expired',
            entityType: 'Subscription',
            entityId: 'workspace',
            changedFields: ['status', 'planId'],
            at: new Date(now()).toISOString(),
          };
          let saved;
          try {
            saved = await stores.updateSubscriptionWithAudit('expire_trial', null, auditEvent);
          } catch {
            return json({
              error: 'Expired trial could not be persisted safely.',
              code: 'SUBSCRIPTION_EXPIRY_PERSISTENCE_UNAVAILABLE',
            }, 503);
          }
          if (saved?.saved === true) {
            if (!saved.subscription || saved.subscription.status !== 'expired' || saved.subscription.planId !== 'free'
              || saved.subscription.currentPeriodEnd !== saved.subscription.trialEndsAt) {
              return json({
                error: 'Expired trial persistence returned an unexpected result.',
                code: 'SUBSCRIPTION_EXPIRY_RESULT_INVALID',
              }, 503);
            }
            responseSettings = {
              ...settings,
              billing: { ...billing, subscription: saved.subscription, planId: 'free' },
            };
            responseBilling = responseSettings.billing;
            subscription = subscriptionSummary(saved.subscription, new Date(now()));
          } else {
            responseSettings = await stores.readStore('settings') ?? {};
            responseBilling = responseSettings.billing || {};
            const latest = responseBilling.subscription || {
              status: 'free',
              planId: responseBilling.planId || 'free',
              trialUsed: false,
            };
            subscription = subscriptionSummary(latest, new Date(now()));
            if (subscription.trialExpired) {
              return json({
                error: 'Expired trial persistence conflicted with a newer workspace update.',
                code: 'SUBSCRIPTION_EXPIRY_CONFLICT',
              }, 409);
            }
          }
        }
        const resolved = resolveWorkspaceEntitlements(responseSettings, new Date(now()));
        plan = resolved.plan;
        entitlements = resolved.entitlements;
      }

      let publicPlans = [];
      let planCatalogueStatus = 'unavailable';
      if (typeof stores.readPublishedPlanCatalog === 'function') {
        try {
          publicPlans = await stores.readPublishedPlanCatalog(50);
          if (!Array.isArray(publicPlans)) throw new Error('Published plan catalogue is invalid.');
          planCatalogueStatus = publicPlans.length ? 'published' : 'empty';
        } catch {
          return json({
            error: 'Published billing catalogue is unavailable.',
            code: 'BILLING_CATALOGUE_UNAVAILABLE',
          }, 503);
        }
      }
      const hasPurchasablePlan = publicPlans.some((item) =>
        (Number.isFinite(Number(item.monthlyPriceInr)) && Number(item.monthlyPriceInr) > 0)
        || (Number.isFinite(Number(item.annualPriceInr)) && Number(item.annualPriceInr) > 0));
      const checkoutAvailable = provider?.ready === true && provider?.mode === 'sandbox' && hasPurchasablePlan;
      return json({
        subscription,
        plan: { id: plan.id, name: plan.name },
        entitlements,
        publicPlans,
        planCatalogueStatus,
        checkoutAvailable,
        checkoutMode: checkoutAvailable ? 'sandbox' : null,
        checkoutUnavailableReason: !hasPurchasablePlan ? 'NO_PUBLISHED_PAID_PLAN'
          : !checkoutAvailable ? 'CASHFREE_NOT_CONFIGURED' : null,
        billingInvoices: Array.isArray(responseBilling.invoices) ? responseBilling.invoices : [],
        trialPolicy: { days: 14, noCardRequired: true, automaticDowngrade: 'free', autoCharge: false },
      });
    }

    const workspace = await stores.readStore('workspace') ?? {};
    const { plan, entitlements, subscription } = resolveWorkspaceEntitlements(settings, new Date(now()));
    const publishedPlans = typeof stores.readPublishedPlanCatalog === 'function'
      ? await stores.readPublishedPlanCatalog(50)
      : [];
    if (!Array.isArray(publishedPlans)) throw new Error('Published plan catalogue is invalid.');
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
      catalogue: { version: 2, draft: false, publicPlans: publishedPlans },
      enforcement: { enabled: enforcementEnabled, activeJobs: enforcementEnabled, reason: enforcementEnabled ? 'Workspace SaaS enforcement is enabled.' : 'Draft SaaS entitlements are informational; current workspace features are not blocked.' },
    });
  } catch {
    return json({ error: 'Billing data could not be verified. Try again later.' }, 503);
  }
}
