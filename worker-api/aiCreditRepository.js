import { normalizeAiCreditReservationInput, normalizeAiCreditReservationResult, normalizeAiCreditSettlementResult } from './aiCreditReservation.js';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function projectOrigin(value) {
  let url; try { url = new URL(String(value || '').trim()); } catch { throw new Error('RecruitOS Supabase URL is invalid.'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw new Error('RecruitOS Supabase URL must be an HTTPS project origin.');
  return url;
}
function boundedText(value, name, max) {
  if (typeof value !== 'string' || !value.trim() || value.length > max || /[\r\n]/.test(value)) throw new TypeError(name + ' is invalid.');
  return value.trim();
}
async function sha256Hex(value, cryptoImpl) {
  if (!cryptoImpl?.subtle?.digest) throw new Error('RecruitOS AI consent hashing is unavailable.');
  const digest = new Uint8Array(await cryptoImpl.subtle.digest('SHA-256', new TextEncoder().encode(value)));
  return [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

const BILLING_SUBSCRIPTION_STATUSES = new Set(['free', 'trialing', 'active', 'past_due', 'grace_period', 'cancelled', 'expired']);
const BILLING_ENTRY_TYPES = new Set(['included_grant', 'usage', 'refund', 'purchase', 'admin_adjustment', 'expiration']);
const BILLING_BUCKETS = new Set(['included', 'purchased', 'admin', 'unmetered']);
function rpcObject(data, label) {
  const value = Array.isArray(data) && data.length === 1 ? data[0] : data;
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(label + ' returned invalid data.');
  return value;
}
function nullableTimestamp(value, label) {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) throw new Error(label + ' timestamp is invalid.');
  return value;
}
function normalizeBillingProjection(data, limit) {
  const value = rpcObject(data, 'RecruitOS billing read RPC');
  if (value.available !== true || typeof value.subscriptionAvailable !== 'boolean'
    || typeof value.entitlementActive !== 'boolean' || !value.aiCredits || typeof value.aiCredits !== 'object'
    || !Array.isArray(value.entries) || value.entries.length > limit
    || !Number.isSafeInteger(value.totalEntries) || value.totalEntries < value.entries.length) {
    throw new Error('RecruitOS billing read projection is unavailable or invalid.');
  }
  let subscription = null;
  let plan = null;
  if (value.subscriptionAvailable) {
    const row = value.subscription;
    if (!row || typeof row !== 'object' || !BILLING_SUBSCRIPTION_STATUSES.has(row.status)
      || !UUID.test(String(row.planVersionId || '')) || !['monthly', 'annual', null].includes(row.billingInterval)
      || typeof row.trialUsed !== 'boolean' || !Number.isSafeInteger(row.revision) || row.revision < 1) {
      throw new Error('RecruitOS billing subscription projection is invalid.');
    }
    subscription = {
      status: row.status, planVersionId: row.planVersionId, billingInterval: row.billingInterval,
      trialUsed: row.trialUsed, trialStartedAt: nullableTimestamp(row.trialStartedAt, 'Trial start'),
      trialEndsAt: nullableTimestamp(row.trialEndsAt, 'Trial end'),
      currentPeriodStart: nullableTimestamp(row.currentPeriodStart, 'Subscription period start'),
      currentPeriodEnd: nullableTimestamp(row.currentPeriodEnd, 'Subscription period end'),
      graceEndsAt: nullableTimestamp(row.graceEndsAt, 'Subscription grace end'),
      cancelAtPeriodEnd: row.cancelAtPeriodEnd === true,
      cancelledAt: nullableTimestamp(row.cancelledAt, 'Subscription cancellation'),
      revision: row.revision,
    };
    const sourcePlan = value.plan;
    if (!sourcePlan || typeof sourcePlan !== 'object'
      || typeof sourcePlan.id !== 'string' || !/^[a-z][a-z0-9_-]{0,63}$/.test(sourcePlan.id)
      || typeof sourcePlan.name !== 'string' || !sourcePlan.name.trim()
      || !Number.isSafeInteger(sourcePlan.version) || sourcePlan.version < 1
      || sourcePlan.currency !== 'INR'
      || (sourcePlan.monthlyPricePaise !== null && !Number.isSafeInteger(Number(sourcePlan.monthlyPricePaise)))
      || (sourcePlan.annualPricePaise !== null && !Number.isSafeInteger(Number(sourcePlan.annualPricePaise)))
      || (sourcePlan.includedAiCredits !== null && (!Number.isSafeInteger(sourcePlan.includedAiCredits) || sourcePlan.includedAiCredits < 0))
      || !Number.isSafeInteger(sourcePlan.trialDays) || sourcePlan.trialDays < 0 || sourcePlan.trialDays > 30
      || !sourcePlan.entitlements || typeof sourcePlan.entitlements !== 'object' || Array.isArray(sourcePlan.entitlements)) {
      throw new Error('RecruitOS billing plan projection is invalid.');
    }
    plan = {
      id: sourcePlan.id, name: sourcePlan.name, status: String(sourcePlan.status || ''),
      version: sourcePlan.version, currency: sourcePlan.currency,
      monthlyPricePaise: sourcePlan.monthlyPricePaise === null ? null : Number(sourcePlan.monthlyPricePaise),
      annualPricePaise: sourcePlan.annualPricePaise === null ? null : Number(sourcePlan.annualPricePaise),
      includedAiCredits: sourcePlan.includedAiCredits, trialDays: sourcePlan.trialDays,
      entitlements: sourcePlan.entitlements,
    };
  } else if (value.subscription !== null || value.plan !== null) {
    throw new Error('RecruitOS billing projection returned an unprovisioned subscription with plan data.');
  }
  const credits = value.aiCredits;
  if (typeof credits.month !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(credits.month)
    || (credits.includedCredits !== null && (!Number.isSafeInteger(credits.includedCredits) || credits.includedCredits < 0))
    || !Number.isSafeInteger(credits.usedCredits) || credits.usedCredits < 0
    || (credits.remainingIncludedCredits !== null && (!Number.isSafeInteger(credits.remainingIncludedCredits) || credits.remainingIncludedCredits < 0))
    || typeof credits.byTask !== 'object' || credits.byTask === null || Array.isArray(credits.byTask)
    || typeof credits.bucketBalances !== 'object' || credits.bucketBalances === null || Array.isArray(credits.bucketBalances)
    || typeof credits.enforcementEnabled !== 'boolean') {
    throw new Error('RecruitOS billing credit summary is invalid.');
  }
  const entries = value.entries.map((entry) => {
    const delta = Number(entry?.creditsDelta);
    if (!entry || !UUID.test(String(entry.id || '')) || !BILLING_ENTRY_TYPES.has(entry.entryType)
      || !BILLING_BUCKETS.has(entry.bucket) || !Number.isSafeInteger(delta)
      || typeof entry.month !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(entry.month)
      || typeof entry.createdAt !== 'string' || !Number.isFinite(Date.parse(entry.createdAt))) {
      throw new Error('RecruitOS billing ledger entry is invalid.');
    }
    return {
      id: entry.id, type: entry.entryType, bucket: entry.bucket, creditsDelta: delta, month: entry.month,
      ...(typeof entry.task === 'string' && entry.task ? { task: entry.task } : {}),
      ...(typeof entry.referenceId === 'string' && entry.referenceId ? { referenceId: entry.referenceId } : {}),
      ...(typeof entry.reason === 'string' && entry.reason ? { reason: entry.reason } : {}),
      ...(typeof entry.actorId === 'string' && entry.actorId ? { actorId: entry.actorId } : {}),
      createdAt: entry.createdAt,
      ...(entry.expiresAt ? { expiresAt: nullableTimestamp(entry.expiresAt, 'Ledger expiry') } : {}),
    };
  });
  return {
    available: true, subscriptionAvailable: value.subscriptionAvailable, entitlementActive: value.entitlementActive,
    subscription, plan, aiCredits: {
      month: credits.month, includedCredits: credits.includedCredits, usedCredits: credits.usedCredits,
      remainingIncludedCredits: credits.remainingIncludedCredits, byTask: credits.byTask,
      updatedAt: nullableTimestamp(credits.updatedAt, 'AI credit update'),
      bucketBalances: credits.bucketBalances, enforcementEnabled: credits.enforcementEnabled,
    }, entries, totalEntries: value.totalEntries,
  };
}
function normalizePublishedPlanCatalogue(data) {
  const value = rpcObject(data, 'RecruitOS published plan catalogue RPC');
  if (value.available !== true || typeof value.draft !== 'boolean'
    || !Number.isSafeInteger(value.version) || value.version < 0
    || !Array.isArray(value.publicPlans) || value.draft !== (value.publicPlans.length === 0)) {
    throw new Error('RecruitOS published plan catalogue is unavailable or invalid.');
  }
  const publicPlans = value.publicPlans.map((plan) => {
    if (!plan || typeof plan !== 'object' || typeof plan.id !== 'string'
      || !/^[a-z][a-z0-9_-]{0,63}$/.test(plan.id) || typeof plan.name !== 'string' || !plan.name.trim()
      || !UUID.test(String(plan.versionId || '')) || !Number.isSafeInteger(plan.version) || plan.version < 1
      || plan.currency !== 'INR'
      || (plan.monthlyPricePaise !== null && (!Number.isSafeInteger(Number(plan.monthlyPricePaise)) || Number(plan.monthlyPricePaise) < 0))
      || (plan.annualPricePaise !== null && (!Number.isSafeInteger(Number(plan.annualPricePaise)) || Number(plan.annualPricePaise) < 0))
      || (plan.includedAiCredits !== null && (!Number.isSafeInteger(plan.includedAiCredits) || plan.includedAiCredits < 0))
      || !Number.isSafeInteger(plan.trialDays) || plan.trialDays < 0 || plan.trialDays > 30
      || typeof plan.signupEnabled !== 'boolean'
      || !plan.limits || typeof plan.limits !== 'object' || Array.isArray(plan.limits)
      || !plan.features || typeof plan.features !== 'object' || Array.isArray(plan.features)
      || typeof plan.effectiveAt !== 'string' || !Number.isFinite(Date.parse(plan.effectiveAt))) {
      throw new Error('RecruitOS published plan version is invalid.');
    }
    const monthlyPricePaise = plan.monthlyPricePaise === null ? null : Number(plan.monthlyPricePaise);
    const annualPricePaise = plan.annualPricePaise === null ? null : Number(plan.annualPricePaise);
    return {
      id: plan.id, name: plan.name, versionId: plan.versionId, planVersionId: plan.versionId,
      version: plan.version, currency: plan.currency, monthlyPricePaise, annualPricePaise,
      monthlyPriceInr: monthlyPricePaise === null ? null : monthlyPricePaise / 100,
      annualPriceInr: annualPricePaise === null ? null : annualPricePaise / 100,
      includedAiCredits: plan.includedAiCredits, trialDays: plan.trialDays,
      limits: plan.limits, features: plan.features, signupEnabled: plan.signupEnabled,
      status: 'published', effectiveAt: plan.effectiveAt,
    };
  });
  return { available: true, draft: value.draft, version: value.version, publicPlans };
}
function normalizeSubscriptionMutation(data, expectedStatus) {
  const value = rpcObject(data, 'RecruitOS subscription mutation RPC');
  if (value.ok !== true || typeof value.duplicate !== 'boolean' || !BILLING_SUBSCRIPTION_STATUSES.has(value.status)
    || (!value.duplicate && value.status !== expectedStatus)
    || !Number.isSafeInteger(value.revision) || value.revision < 1) {
    const error = new Error('RecruitOS subscription mutation returned an invalid result.');
    error.status = 503;
    throw error;
  }
  return {
    ok: true, duplicate: value.duplicate, status: value.status, revision: value.revision,
    ...(value.trialEndsAt ? { trialEndsAt: nullableTimestamp(value.trialEndsAt, 'Trial end') } : {}),
  };
}

export function createAiCreditReservationRepository({ supabaseUrl, serviceRoleKey, tenantId, fetchImpl = globalThis.fetch, cryptoImpl = globalThis.crypto }) {
  const origin = projectOrigin(supabaseUrl);
  const secret = String(serviceRoleKey || '').trim();
  const tenant = String(tenantId || '').trim().toLowerCase();
  if (!secret || secret.length > 4096 || /[\r\n]/.test(secret)) throw new Error('RecruitOS Supabase service key is invalid.');
  if (!UUID.test(tenant)) throw new Error('RecruitOS tenant ID must be a valid UUID.');
  if (typeof fetchImpl !== 'function') throw new Error('RecruitOS AI-credit fetch implementation is unavailable.');
  if (!cryptoImpl?.subtle?.digest) throw new Error('RecruitOS AI-consent hashing is unavailable.');
  async function rpc(name, payload) {
    const response = await fetchImpl(new URL('/rest/v1/rpc/' + name, origin), { method: 'POST', headers: { apikey: secret, Authorization: 'Bearer ' + secret, Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    if (!response?.ok) {
      const error = new Error('RecruitOS AI-credit RPC failed (HTTP ' + (Number(response?.status) || 502) + ').');
      error.status = Number(response?.status) || 502;
      throw error;
    }
    if (response.status === 204) return null;
    try { return await response.json(); } catch { throw new Error('RecruitOS AI-credit RPC returned invalid JSON.'); }
  }
  return Object.freeze({
    async readLedger({ limit = 10_000 } = {}) {
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 10_000) {
        throw new TypeError('AI credit ledger read limit must be between 1 and 10,000.');
      }
      const url = new URL('/rest/v1/ai_credit_ledger', origin);
      url.searchParams.set('select', 'id,entry_type,bucket,credits_delta,month,task,idempotency_key,reference_id,reason,actor_id,created_at,expires_at');
      url.searchParams.set('tenant_id', 'eq.' + tenant);
      url.searchParams.set('order', 'created_at.asc');
      url.searchParams.set('limit', String(limit));
      const response = await fetchImpl(url, {
        method: 'GET',
        headers: { apikey: secret, Authorization: 'Bearer ' + secret, Accept: 'application/json' },
      });
      if (!response?.ok) throw new Error('RecruitOS AI credit ledger could not be read.');
      let rows;
      try { rows = await response.json(); }
      catch { throw new Error('RecruitOS AI credit ledger returned invalid JSON.'); }
      if (!Array.isArray(rows) || rows.length > limit) throw new Error('RecruitOS AI credit ledger returned an unexpected result.');
      return rows.map((row) => ({
        id: row.id,
        type: row.entry_type,
        bucket: row.bucket,
        creditsDelta: Number(row.credits_delta),
        month: row.month,
        ...(row.task ? { task: row.task } : {}),
        idempotencyKey: row.idempotency_key,
        ...(row.reference_id ? { referenceId: row.reference_id } : {}),
        ...(row.reason ? { reason: row.reason } : {}),
        ...(row.actor_id ? { actorId: row.actor_id } : {}),
        createdAt: row.created_at,
        ...(row.expires_at ? { expiresAt: row.expires_at } : {}),
      }));
    },
    async adjustLedger({ creditsDelta, reason, actorId, idempotencyKey }) {
      if (!Number.isSafeInteger(creditsDelta) || creditsDelta === 0 || Math.abs(creditsDelta) > 10_000) {
        throw new TypeError('AI credit adjustment must be a non-zero integer within 10,000 credits.');
      }
      const actor = boundedText(actorId, 'AI credit adjustment actor ID', 128);
      const why = boundedText(reason, 'AI credit adjustment reason', 300);
      const key = boundedText(idempotencyKey, 'AI credit adjustment idempotency key', 128);
      if (!UUID.test(actor) || why.length < 3 || !/^[A-Za-z0-9._:-]{8,128}$/.test(key)) {
        throw new TypeError('AI credit adjustment identity is invalid.');
      }
      const data = await rpc('recruitos_ai_credit_adjust_as_owner', {
        p_tenant_id: tenant, p_credits_delta: creditsDelta, p_reason: why,
        p_actor_id: actor, p_idempotency_key: key,
      });
      const result = Array.isArray(data) && data.length === 1 ? data[0] : data;
      const row = result?.entry;
      const matchesRequest = row
        && String(row.tenant_id || '').toLowerCase() === tenant
        && row.entry_type === 'admin_adjustment' && row.bucket === 'admin'
        && Number(row.credits_delta) === creditsDelta && row.reason === why
        && row.actor_id === actor && row.idempotency_key === key
        && UUID.test(String(row.id || ''));
      if (!result || typeof result.duplicate !== 'boolean' || !matchesRequest) {
        const error = new Error('AI credit adjustment result did not match the requested tenant, actor or idempotency key.');
        error.status = 409;
        throw error;
      }
      return { duplicate: result.duplicate, entry: {
        id: row.id, type: row.entry_type, bucket: row.bucket, creditsDelta: Number(row.credits_delta),
        month: row.month, idempotencyKey: row.idempotency_key, reason: row.reason,
        actorId: row.actor_id, createdAt: row.created_at,
      } };
    },
    async assertOwner({ actorId }) {
      const actor = boundedText(actorId, 'AI owner actor ID', 128);
      if (!UUID.test(actor)) throw new TypeError('AI owner actor ID must be a UUID.');
      await rpc('recruitos_assert_ai_consent_owner', { p_tenant_id: tenant, p_actor_id: actor });
      return { allowed: true };
    },
    async getAiCreditSnapshot({ actorId, generationId, month }) {
      const actor = boundedText(actorId, 'AI actor ID', 128);
      const generation = boundedText(generationId, 'AI generation ID', 128);
      if (!UUID.test(generation) || !/^\d{4}-(0[1-9]|1[0-2])$/.test(String(month || ''))) throw new TypeError('AI entitlement snapshot identity is invalid.');
      const data = await rpc('recruitos_get_ai_credit_snapshot', { p_tenant_id: tenant, p_actor_id: actor, p_generation_id: generation, p_month: month });
      if (!data || data.available !== true || !UUID.test(String(data.snapshotId || '')) || typeof data.planId !== 'string' || !data.planId.trim()
        || typeof data.planVersion !== 'string' || !data.planVersion.trim()
        || (data.includedCredits !== null && (!Number.isSafeInteger(data.includedCredits) || data.includedCredits < 0))
        || !Number.isSafeInteger(data.priorUsageCredits) || data.priorUsageCredits < 0 || typeof data.enforcementEnabled !== 'boolean') {
        throw new Error('Durable AI entitlement snapshot is unavailable or invalid.');
      }
      return { source: 'durable', snapshotId: data.snapshotId, planId: data.planId, planVersion: data.planVersion, includedCredits: data.includedCredits, priorUsageCredits: data.priorUsageCredits, enforcementEnabled: data.enforcementEnabled };
    },
    async authorizeAndAudit({ actorId, generationId, task, provider, purpose, subjectRefs = [] }) {
      const actor = boundedText(actorId, 'AI actor ID', 128);
      const generation = boundedText(generationId, 'AI generation ID', 128);
      if (!UUID.test(generation) || !['match', 'jd', 'cv', 'email'].includes(task) || provider !== 'gemini' || purpose !== 'external_ai_processing'
        || !Array.isArray(subjectRefs) || subjectRefs.length > 50 || subjectRefs.some((ref) => typeof ref !== 'string' || !UUID.test(ref)) || new Set(subjectRefs).size !== subjectRefs.length) {
        throw new TypeError('AI processing consent request is invalid.');
      }
      const data = await rpc('recruitos_authorize_ai_processing', { p_tenant_id: tenant, p_actor_id: actor, p_generation_id: generation, p_task: task, p_provider: provider, p_purpose: purpose, p_subject_refs: subjectRefs });
      if (!data || typeof data.allowed !== 'boolean' || !UUID.test(String(data.auditReference || ''))) throw new Error('AI processing consent audit result is invalid.');
      return { allowed: data.allowed, auditReference: data.auditReference, reason: typeof data.reason === 'string' ? data.reason.slice(0, 120) : null };
    },
    async readConsent({ actorId }) {
      const actor = boundedText(actorId, 'AI consent actor ID', 128);
      const data = await rpc('recruitos_read_ai_processing_consent', {
        p_tenant_id: tenant,
        p_actor_id: actor,
        p_subject_ref: null,
      });
      const tenantConsent = data?.tenant;
      if (!tenantConsent || !['missing', 'granted', 'withdrawn'].includes(tenantConsent.status)) {
        throw new Error('Tenant AI consent status is invalid.');
      }
      return {
        status: tenantConsent.status,
        consentVersion: typeof tenantConsent.consentVersion === 'string' ? tenantConsent.consentVersion : null,
        grantedAt: tenantConsent.grantedAt || null,
        withdrawnAt: tenantConsent.withdrawnAt || null,
        updatedAt: tenantConsent.updatedAt || null,
      };
    },
    async setConsent({ actorId, action, consentVersion, evidenceRef, idempotencyKey }) {
      const actor = boundedText(actorId, 'AI consent actor ID', 128);
      const normalizedAction = boundedText(action, 'AI consent action', 16);
      const version = boundedText(consentVersion, 'AI consent version', 64);
      const evidence = boundedText(evidenceRef, 'AI consent evidence reference', 128);
      const key = boundedText(idempotencyKey, 'AI consent idempotency key', 128);
      if (!['grant', 'withdraw'].includes(normalizedAction)
        || !/^[A-Za-z0-9._:-]{1,64}$/.test(version)
        || !/^[A-Za-z0-9._:-]{3,128}$/.test(evidence)
        || !/^[A-Za-z0-9._:-]{8,128}$/.test(key)) {
        throw new TypeError('Tenant AI consent mutation is invalid.');
      }
      const requestValue = {
        scope: 'tenant',
        subjectRef: null,
        action: normalizedAction,
        consentVersion: version,
        evidenceRef: evidence,
        idempotencyKey: key,
      };
      const [evidenceRefHash, requestHash] = await Promise.all([
        sha256Hex(evidence, cryptoImpl),
        sha256Hex(JSON.stringify(requestValue), cryptoImpl),
      ]);
      const data = await rpc('recruitos_set_ai_processing_consent', {
        p_tenant_id: tenant,
        p_actor_id: actor,
        p_scope: 'tenant',
        p_subject_ref: null,
        p_action: normalizedAction,
        p_consent_version: version,
        p_evidence_ref: evidence,
        p_evidence_ref_hash: evidenceRefHash,
        p_idempotency_key: key,
        p_request_hash: requestHash,
      });
      if (!data || data.allowed !== true || !['granted', 'withdrawn'].includes(data.status)
        || !UUID.test(String(data.auditReference || ''))) {
        throw new Error('Tenant AI consent mutation was not confirmed.');
      }
      return {
        status: data.status,
        duplicate: data.duplicate === true,
        consentVersion: typeof data.consentVersion === 'string' ? data.consentVersion : version,
        auditReference: data.auditReference,
        recordedAt: data.recordedAt || null,
      };
    },
    async reserve(input) {
      const normalized = normalizeAiCreditReservationInput(input);
      const data = await rpc('recruitos_ai_credit_reserve_versioned', { p_tenant_id: tenant, p_snapshot_id: normalized.snapshotId, p_task: normalized.task, p_generation_id: normalized.generationId, p_actor_id: normalized.actorId, p_ttl_seconds: normalized.ttlSeconds });
      return normalizeAiCreditReservationResult(data);
    },
    async settle({ generationId, outcome }) {
      const key = typeof generationId === 'string' ? generationId.trim() : '';
      if (!key || !UUID.test(key) || key !== generationId || !['success', 'failure'].includes(outcome)) throw new TypeError('RecruitOS AI-credit settlement identity is invalid.');
      const data = await rpc('recruitos_ai_credit_settle_versioned', { p_tenant_id: tenant, p_generation_id: key, p_outcome: outcome });
      return normalizeAiCreditSettlementResult(data);
    },

    async readBillingProjection({ actorId, limit = 50 } = {}) {
      const actor = boundedText(actorId, 'Billing actor ID', 128);
      if (!UUID.test(actor) || !Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
        throw new TypeError('Billing read identity or limit is invalid.');
      }
      const data = await rpc('recruitos_billing_read', { p_tenant_id: tenant, p_actor_id: actor, p_limit: limit });
      return normalizeBillingProjection(data, limit);
    },
    async readPublishedPlanCatalogue({ actorId } = {}) {
      const actor = boundedText(actorId, 'Billing catalogue actor ID', 128);
      if (!UUID.test(actor)) throw new TypeError('Billing catalogue actor ID must be a UUID.');
      const data = await rpc('recruitos_billing_plan_catalogue_read', { p_tenant_id: tenant, p_actor_id: actor });
      return normalizePublishedPlanCatalogue(data);
    },
    async reconcileSubscriptionExpiry() {
      const data = await rpc('recruitos_subscription_reconcile_expiry', { p_tenant_id: tenant });
      const value = rpcObject(data, 'RecruitOS subscription expiry reconciliation RPC');
      if (value.ok !== true || typeof value.changed !== 'boolean'
        || (value.revision !== undefined && (!Number.isSafeInteger(value.revision) || value.revision < 1))
        || (value.status !== undefined && !BILLING_SUBSCRIPTION_STATUSES.has(value.status))) {
        throw new Error('RecruitOS subscription expiry reconciliation returned an invalid result.');
      }
      return { ok: true, changed: value.changed, ...(value.status ? { status: value.status } : {}), ...(value.revision ? { revision: value.revision } : {}), ...(value.reason ? { reason: String(value.reason).slice(0, 80) } : {}) };
    },
    async startTrial({ actorId, planVersionId, idempotencyKey } = {}) {
      const actor = boundedText(actorId, 'Subscription actor ID', 128);
      const versionId = boundedText(planVersionId, 'Trial plan version ID', 64);
      const key = boundedText(idempotencyKey, 'Trial idempotency key', 122);
      if (!UUID.test(actor) || !UUID.test(versionId) || !/^[A-Za-z0-9._:-]{8,122}$/.test(key)) {
        throw new TypeError('Trial mutation identity is invalid.');
      }
      return normalizeSubscriptionMutation(await rpc('recruitos_subscription_start_trial', {
        p_tenant_id: tenant, p_actor_id: actor, p_plan_version_id: versionId, p_idempotency_key: key,
      }), 'trialing');
    },
    async switchToFree({ actorId, planVersionId, idempotencyKey } = {}) {
      const actor = boundedText(actorId, 'Subscription actor ID', 128);
      const versionId = boundedText(planVersionId, 'Free plan version ID', 64);
      const key = boundedText(idempotencyKey, 'Free-plan idempotency key', 122);
      if (!UUID.test(actor) || !UUID.test(versionId) || !/^[A-Za-z0-9._:-]{8,122}$/.test(key)) {
        throw new TypeError('Free-plan mutation identity is invalid.');
      }
      return normalizeSubscriptionMutation(await rpc('recruitos_subscription_switch_free', {
        p_tenant_id: tenant, p_actor_id: actor, p_free_plan_version_id: versionId, p_idempotency_key: key,
      }), 'free');
    },
    async refund({ generationId, actorId, reason, idempotencyKey }) {
      const generation = boundedText(generationId, 'AI generation ID', 128);
      const actor = boundedText(actorId, 'AI actor ID', 128);
      const why = boundedText(reason, 'Refund reason', 500);
      const key = boundedText(idempotencyKey, 'Refund idempotency key', 128);
      if (!UUID.test(generation) || !/^[A-Za-z0-9._:-]{8,128}$/.test(key)) throw new TypeError('AI refund identity is invalid.');
      const data = await rpc('recruitos_ai_credit_refund', { p_tenant_id: tenant, p_generation_id: generation, p_actor_id: actor, p_reason: why, p_idempotency_key: key });
      if (!data || typeof data.allowed !== 'boolean' || typeof data.duplicate !== 'boolean') throw new Error('AI credit refund RPC returned an invalid result.');
      return { allowed: data.allowed, duplicate: data.duplicate, status: String(data.status || ''), entry: data.entry && typeof data.entry === 'object' ? data.entry : null };
    },
  });
}
