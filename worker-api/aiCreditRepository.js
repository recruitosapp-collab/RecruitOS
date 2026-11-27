import {
  normalizeAiCreditReservationInput,
  normalizeAiCreditReservationResult,
  normalizeAiCreditSettlementResult,
} from '../server/aiCreditReservation.js';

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

/**
 * Worker-only adapter for the durable AI-credit reservation RPCs.
 * Tenant identity and the Supabase service-role key are bound in this closure;
 * neither can be overridden by request payloads or returned to callers.
 */
export function createAiCreditReservationRepository({
  supabaseUrl,
  serviceRoleKey,
  tenantId,
  fetchImpl = globalThis.fetch,
}) {
  const origin = projectOrigin(supabaseUrl);
  const secret = String(serviceRoleKey || '').trim();
  const tenant = String(tenantId || '').trim().toLowerCase();
  if (!secret || secret.length > 4096 || /[\r\n]/.test(secret)) {
    throw new Error('RecruitOS Supabase service key is invalid.');
  }
  if (!UUID_PATTERN.test(tenant)) throw new Error('RecruitOS tenant ID must be a valid UUID.');
  if (typeof fetchImpl !== 'function') throw new Error('RecruitOS AI-credit fetch implementation is unavailable.');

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
    if (!response?.ok) {
      throw new Error('RecruitOS AI-credit RPC failed (HTTP ' + (Number(response?.status) || 502) + ').');
    }
    try {
      return await response.json();
    } catch {
      throw new Error('RecruitOS AI-credit RPC returned invalid JSON.');
    }
  }

  return Object.freeze({
    async reserve(input) {
      const normalized = normalizeAiCreditReservationInput(input);
      const snapshotId = String(input?.entitlementSnapshotId || '').trim();
      const planCode = String(input?.planId || '').trim();
      const planVersion = Number(input?.planVersion);
      if (!UUID_PATTERN.test(snapshotId) || !/^[a-z][a-z0-9_-]{1,31}$/.test(planCode)
        || !Number.isSafeInteger(planVersion) || planVersion < 1) {
        throw new TypeError('A durable plan-versioned AI entitlement snapshot is required.');
      }
      const data = await rpc('recruitos_ai_credit_reserve_with_snapshot', {
        p_tenant_id: tenant,
        p_month: normalized.month,
        p_task: normalized.task,
        p_generation_id: normalized.generationId,
        p_included_credits: normalized.includedCredits,
        p_prior_usage_credits: normalized.priorUsageCredits,
        p_enforcement_enabled: normalized.enforcementEnabled,
        p_actor_id: normalized.actorId,
        p_ttl_seconds: normalized.ttlSeconds,
        p_entitlement_snapshot_id: snapshotId,
        p_plan_code: planCode,
        p_plan_version: planVersion,
      });
      return normalizeAiCreditReservationResult(data);
    },

    async settle({ generationId, outcome }) {
      const key = typeof generationId === 'string' ? generationId.trim() : '';
      if (!key || key.length > 128 || key !== generationId || !['success', 'failure'].includes(outcome)) {
        throw new TypeError('RecruitOS AI-credit settlement identity is invalid.');
      }
      const data = await rpc('recruitos_ai_credit_settle_reservation', {
        p_tenant_id: tenant,
        p_generation_id: key,
        p_outcome: outcome,
      });
      return normalizeAiCreditSettlementResult(data);
    },
  });
}
