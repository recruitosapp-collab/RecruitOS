const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const TASKS = new Set(['match', 'jd', 'cv', 'email']);

function originOf(value) {
  let url;
  try { url = new URL(String(value || '').trim()); } catch { throw new Error('RecruitOS Supabase URL is invalid.'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('RecruitOS Supabase URL must be an HTTPS project origin.');
  }
  return url;
}

function serviceKey(value) {
  const key = String(value || '').trim();
  if (!key || key.length > 4096 || /[\r\n]/.test(key)) throw new Error('RecruitOS Supabase service key is invalid.');
  return key;
}

function object(value) { return value && typeof value === 'object' && !Array.isArray(value); }

/** Server-only, tenant-closure-bound entitlement and DPDP consent RPC adapter. */
export function createAiGovernanceRepository({ supabaseUrl, serviceRoleKey, tenantId, fetchImpl = globalThis.fetch }) {
  const origin = originOf(supabaseUrl);
  const secret = serviceKey(serviceRoleKey);
  const tenant = String(tenantId || '').trim().toLowerCase();
  if (!UUID.test(tenant)) throw new Error('RecruitOS tenant ID must be a valid UUID.');
  if (typeof fetchImpl !== 'function') throw new Error('RecruitOS governance fetch implementation is unavailable.');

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
    if (!response?.ok) throw new Error('RecruitOS governance RPC failed (HTTP ' + (Number(response?.status) || 502) + ').');
    try { return await response.json(); }
    catch { throw new Error('RecruitOS governance RPC returned invalid JSON.'); }
  }

  return Object.freeze({
    async getAiCreditSnapshot({ month }) {
      if (!MONTH.test(String(month || ''))) throw new TypeError('AI entitlement month is invalid.');
      const data = await rpc('recruitos_billing_get_ai_credit_snapshot', {
        p_tenant_id: tenant,
        p_month: month,
      });
      if (!object(data) || data.ready !== true || data.source !== 'durable'
        || !UUID.test(String(data.snapshotId || ''))
        || typeof data.planId !== 'string' || !/^[a-z][a-z0-9_-]{1,31}$/.test(data.planId)
        || !/^[1-9]\d{0,8}$/.test(String(data.planVersion || ''))
        || !(data.includedCredits === null || (Number.isSafeInteger(data.includedCredits) && data.includedCredits >= 0))
        || !Number.isSafeInteger(data.priorUsageCredits) || data.priorUsageCredits < 0
        || typeof data.enforcementEnabled !== 'boolean') {
        throw new Error('Durable AI entitlement snapshot is unavailable or invalid.');
      }
      return {
        source: 'durable',
        snapshotId: data.snapshotId,
        planId: data.planId,
        planVersion: String(data.planVersion),
        includedCredits: data.includedCredits,
        priorUsageCredits: data.priorUsageCredits,
        enforcementEnabled: data.enforcementEnabled,
      };
    },

    async authorizeAndAudit({ actorId, generationId, task, provider, purpose, subjectRefs = [] }) {
      if (!UUID.test(String(generationId || '')) || !TASKS.has(task) || provider !== 'gemini'
        || purpose !== 'external_ai_processing' || typeof actorId !== 'string'
        || !actorId.trim() || actorId.length > 128 || !Array.isArray(subjectRefs)
        || subjectRefs.length > 50 || subjectRefs.some((id) => !UUID.test(String(id)))
        || new Set(subjectRefs).size !== subjectRefs.length) {
        throw new TypeError('External AI consent request is invalid.');
      }
      const data = await rpc('recruitos_authorize_external_ai_processing', {
        p_tenant_id: tenant,
        p_actor_id: actorId,
        p_generation_id: generationId,
        p_task: task,
        p_provider: provider,
        p_purpose: purpose,
        p_subject_refs: subjectRefs,
      });
      if (!object(data) || typeof data.allowed !== 'boolean') throw new Error('External AI consent RPC returned an invalid result.');
      if (!data.allowed) return { allowed: false, reason: typeof data.reason === 'string' ? data.reason : 'CONSENT_REQUIRED' };
      if (!UUID.test(String(data.auditReference || ''))) throw new Error('External AI consent audit reference is invalid.');
      return { allowed: true, auditReference: data.auditReference };
    },
  });
}
