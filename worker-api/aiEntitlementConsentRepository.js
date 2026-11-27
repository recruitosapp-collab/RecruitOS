const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function projectOrigin(value) {
  let url;
  try { url = new URL(String(value || '').trim()); }
  catch { throw new Error('RecruitOS Supabase URL is invalid.'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('RecruitOS Supabase URL must be an HTTPS project origin.');
  }
  return url;
}

function createRpcClient({ supabaseUrl, serviceRoleKey, tenantId, fetchImpl = globalThis.fetch }) {
  const origin = projectOrigin(supabaseUrl);
  const secret = String(serviceRoleKey || '').trim();
  const tenant = String(tenantId || '').trim().toLowerCase();
  if (!secret || secret.length > 4096 || /[\\r\\n]/.test(secret)) throw new Error('RecruitOS Supabase service key is invalid.');
  if (!UUID_PATTERN.test(tenant)) throw new Error('RecruitOS tenant ID must be a valid UUID.');
  if (typeof fetchImpl !== 'function') throw new Error('RecruitOS billing fetch implementation is unavailable.');

  async function rpc(name, payload) {
    const response = await fetchImpl(new URL('/rest/v1/rpc/' + name, origin), {
      method: 'POST',
      headers: { apikey: secret, Authorization: 'Bearer ' + secret, Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, p_tenant_id: tenant }),
    });
    if (!response?.ok) throw new Error('RecruitOS billing RPC failed (HTTP ' + (Number(response?.status) || 502) + ').');
    try { return await response.json(); }
    catch { throw new Error('RecruitOS billing RPC returned invalid JSON.'); }
  }
  return { tenant, rpc };
}

export function createAiEntitlementRepository(config) {
  const { rpc } = createRpcClient(config);
  return Object.freeze({
    async getAiCreditSnapshot({ month }) {
      if (typeof month !== 'string' || !/^\\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new TypeError('AI entitlement month is invalid.');
      const data = await rpc('recruitos_get_ai_entitlement_snapshot', { p_month: month });
      if (data == null) return null;
      if (typeof data !== 'object' || Array.isArray(data)) throw new Error('AI entitlement RPC returned an invalid snapshot.');
      return {
        source: data.source,
        snapshotId: data.snapshotId,
        planId: data.planId,
        planVersion: data.planVersion,
        includedCredits: data.includedCredits,
        priorUsageCredits: data.priorUsageCredits,
        enforcementEnabled: data.enforcementEnabled,
      };
    },
  });
}

export function createAiConsentRepository(config) {
  const { rpc } = createRpcClient(config);
  return Object.freeze({
    async authorizeAndAudit({ actorId, generationId, task, provider, purpose, subjectRefs }) {
      if (!UUID_PATTERN.test(String(generationId || '')) || typeof actorId !== 'string' || !actorId.trim()
        || !['match', 'jd', 'cv', 'email'].includes(task) || provider !== 'gemini'
        || purpose !== 'external_ai_processing' || !Array.isArray(subjectRefs) || subjectRefs.length > 50
        || subjectRefs.some((value) => !UUID_PATTERN.test(String(value)))) {
        throw new TypeError('External AI consent authorization request is invalid.');
      }
      const data = await rpc('recruitos_authorize_external_ai_processing', {
        p_actor_id: actorId, p_generation_id: generationId, p_task: task,
        p_provider: provider, p_purpose: purpose, p_subject_refs: subjectRefs,
      });
      if (!data || typeof data.allowed !== 'boolean' || typeof data.auditReference !== 'string') {
        throw new Error('External AI consent RPC returned an invalid result.');
      }
      return { allowed: data.allowed, auditReference: data.auditReference, reason: data.reason || null };
    },
  });
}

export function createAiBillingRepository(config) {
  const { rpc } = createRpcClient(config);
  return Object.freeze({
    async getAiCreditSnapshot({ month }) {
      if (typeof month !== 'string' || !/^\\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new TypeError('AI entitlement month is invalid.');
      return rpc('recruitos_get_ai_entitlement_snapshot', { p_month: month });
    },
    async listLedger({ limit = 50 } = {}) {
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw new TypeError('AI ledger limit is invalid.');
      const data = await rpc('recruitos_list_ai_credit_ledger', { p_limit: limit });
      if (!data || !Array.isArray(data.entries) || !data.summary || typeof data.summary !== 'object') {
        throw new Error('AI ledger RPC returned an invalid result.');
      }
      return data;
    },
    async refundGeneration({ generationId, actorId, reason }) {
      const key = typeof generationId === 'string' ? generationId.trim() : '';
      const actor = typeof actorId === 'string' ? actorId.trim() : '';
      const note = typeof reason === 'string' ? reason.trim() : '';
      if (!UUID_PATTERN.test(key) || !actor || actor.length > 128 || note.length < 3 || note.length > 300) {
        throw new TypeError('AI generation refund request is invalid.');
      }
      const data = await rpc('recruitos_ai_credit_refund_generation', {
        p_generation_id: key, p_actor_id: actor, p_reason: note,
        p_idempotency_key: 'ai-generation-refund:' + key,
      });
      if (!data || typeof data.allowed !== 'boolean' || !data.entry || typeof data.entry !== 'object') {
        throw new Error('AI generation refund RPC returned an invalid result.');
      }
      return data;
    },
  });
}
