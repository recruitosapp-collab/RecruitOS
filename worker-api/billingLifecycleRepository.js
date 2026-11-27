const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const IDEMPOTENCY = /^[A-Za-z0-9._:-]{1,128}$/;

function projectOrigin(value) {
  let url;
  try { url = new URL(String(value || '').trim()); } catch { throw new Error('RecruitOS Supabase URL is invalid.'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('RecruitOS Supabase URL must be an HTTPS project origin.');
  }
  return url;
}

function validIdempotency(value) {
  return typeof value === 'string' && IDEMPOTENCY.test(value.trim()) && value === value.trim();
}

/** Durable Worker billing repository. Tenant and service-role identity are closure-bound. */
export function createBillingLifecycleRepository({ supabaseUrl, serviceRoleKey, tenantId, fetchImpl = globalThis.fetch }) {
  const origin = projectOrigin(supabaseUrl);
  const secret = String(serviceRoleKey || '').trim();
  const tenant = String(tenantId || '').trim().toLowerCase();
  if (!secret || secret.length > 4096 || /[\r\n]/.test(secret)) throw new Error('RecruitOS Supabase service key is invalid.');
  if (!UUID.test(tenant)) throw new Error('RecruitOS tenant ID must be a valid UUID.');
  if (typeof fetchImpl !== 'function') throw new Error('RecruitOS billing fetch implementation is unavailable.');

  async function rpc(name, payload) {
    const response = await fetchImpl(new URL('/rest/v1/rpc/' + name, origin), {
      method: 'POST',
      headers: {
        apikey: secret,
        Authorization: 'Bearer ' + secret,
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    if (!response?.ok) throw new Error('RecruitOS billing RPC failed (HTTP ' + (Number(response?.status) || 502) + ').');
    try { return await response.json(); } catch { throw new Error('RecruitOS billing RPC returned invalid JSON.'); }
  }

  async function requireIdentity(actorId, idempotencyKey) {
    if (typeof actorId !== 'string' || !actorId.trim() || actorId.length > 128 || !validIdempotency(idempotencyKey)) {
      throw new TypeError('RecruitOS billing actor or idempotency identity is invalid.');
    }
  }

  return Object.freeze({
    async getSnapshot() {
      await rpc('recruitos_billing_reconcile_lifecycle', { p_tenant_id: tenant });
      const data = await rpc('recruitos_billing_get_snapshot', { p_tenant_id: tenant });
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('RecruitOS billing snapshot is invalid.');
      if (data.ready !== true) return { ready: false, reason: typeof data.reason === 'string' ? data.reason : 'BILLING_SNAPSHOT_UNAVAILABLE' };
      if (!data.subscription || !data.plan || !data.snapshot
        || !UUID.test(String(data.snapshot.id || ''))
        || typeof data.subscription.planCode !== 'string'
        || !Number.isSafeInteger(Number(data.subscription.planVersion)) || Number(data.subscription.planVersion) < 1
        || data.snapshot.planCode !== data.subscription.planCode
        || Number(data.snapshot.planVersion) !== Number(data.subscription.planVersion)) {
        throw new Error('RecruitOS billing snapshot plan identity is inconsistent.');
      }
      return data;
    },

    async startTrial({ planCode, planVersion, actorId, idempotencyKey }) {
      await requireIdentity(actorId, idempotencyKey);
      if (typeof planCode !== 'string' || !/^[a-z][a-z0-9_-]{1,31}$/.test(planCode)
        || !Number.isSafeInteger(planVersion) || planVersion < 1) {
        throw new TypeError('RecruitOS trial plan version is invalid.');
      }
      return rpc('recruitos_billing_start_trial', {
        p_tenant_id: tenant, p_plan_code: planCode, p_plan_version: planVersion,
        p_actor_id: actorId, p_idempotency_key: idempotencyKey,
      });
    },

    async switchToFree({ actorId, idempotencyKey }) {
      await requireIdentity(actorId, idempotencyKey);
      return rpc('recruitos_billing_switch_to_free', {
        p_tenant_id: tenant, p_actor_id: actorId, p_idempotency_key: idempotencyKey,
      });
    },

    async cancelAtPeriodEnd({ actorId, idempotencyKey }) {
      await requireIdentity(actorId, idempotencyKey);
      return rpc('recruitos_billing_cancel_at_period_end', {
        p_tenant_id: tenant, p_actor_id: actorId, p_idempotency_key: idempotencyKey,
      });
    },

    async recordUsage({ meterKey, periodStart, periodEnd, delta, limitSnapshot = {}, actorId = null, idempotencyKey }) {
      if (!validIdempotency(idempotencyKey) || !['seats', 'active_jobs', 'storage_bytes', 'ai_credits'].includes(meterKey)
        || !Number.isSafeInteger(delta) || delta === 0 || Math.abs(delta) > 1_000_000_000_000
        || typeof periodStart !== 'string' || typeof periodEnd !== 'string'
        || !/^\d{4}-\d{2}-\d{2}$/.test(periodStart) || !/^\d{4}-\d{2}-\d{2}$/.test(periodEnd)
        || !limitSnapshot || typeof limitSnapshot !== 'object' || Array.isArray(limitSnapshot)) {
        throw new TypeError('RecruitOS usage meter event is invalid.');
      }
      return rpc('recruitos_billing_record_usage', {
        p_tenant_id: tenant, p_meter_key: meterKey, p_period_start: periodStart,
        p_period_end: periodEnd, p_delta: delta, p_limit_snapshot: limitSnapshot,
        p_actor_id: actorId, p_idempotency_key: idempotencyKey,
      });
    },

    async getAiCreditSnapshot(month) {
      if (!/^\\d{4}-(0[1-9]|1[0-2])$/.test(String(month || ''))) throw new TypeError('AI entitlement month is invalid.');
      const data = await rpc('recruitos_billing_get_ai_credit_snapshot', { p_tenant_id: tenant, p_month: month });
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('AI entitlement snapshot is invalid.');
      if (data.ready !== true) return { ready: false, reason: typeof data.reason === 'string' ? data.reason : 'AI_ENTITLEMENT_UNAVAILABLE' };
      if (!UUID.test(String(data.snapshotId || '')) || typeof data.planId !== 'string'
        || !/^[a-z][a-z0-9_-]{1,31}$/.test(data.planId)
        || !/^[1-9]\\d{0,8}$/.test(String(data.planVersion || ''))
        || !(data.includedCredits === null || (Number.isSafeInteger(data.includedCredits) && data.includedCredits >= 0))
        || !Number.isSafeInteger(data.priorUsageCredits) || data.priorUsageCredits < 0
        || typeof data.enforcementEnabled !== 'boolean') {
        throw new Error('AI entitlement snapshot is invalid.');
      }
      return {
        ready: true, source: 'durable', snapshotId: data.snapshotId,
        planId: data.planId, planVersion: Number(data.planVersion),
        includedCredits: data.includedCredits, usedCredits: data.priorUsageCredits,
        enforcementEnabled: data.enforcementEnabled,
      };
    },

    async listLedger(limit = 50) {
      const bounded = Number.isSafeInteger(limit) ? Math.max(1, Math.min(100, limit)) : 50;
      const url = new URL('/rest/v1/ai_credit_ledger', origin);
      url.searchParams.set('select', 'id,entry_type,bucket,credits_delta,month,task,reference_id,reason,actor_id,created_at,expires_at');
      url.searchParams.set('tenant_id', 'eq.' + tenant);
      url.searchParams.set('order', 'created_at.desc');
      url.searchParams.set('limit', String(bounded));
      const response = await fetchImpl(url, {
        method: 'GET',
        headers: { apikey: secret, Authorization: 'Bearer ' + secret, Accept: 'application/json' },
      });
      if (!response?.ok) throw new Error('RecruitOS AI ledger read failed (HTTP ' + (Number(response?.status) || 502) + ').');
      const rows = await response.json();
      if (!Array.isArray(rows)) throw new Error('RecruitOS AI ledger response is invalid.');
      return rows;
    },
  });
}
