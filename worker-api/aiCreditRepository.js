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
export function createAiCreditReservationRepository({ supabaseUrl, serviceRoleKey, tenantId, fetchImpl = globalThis.fetch }) {
  const origin = projectOrigin(supabaseUrl);
  const secret = String(serviceRoleKey || '').trim();
  const tenant = String(tenantId || '').trim().toLowerCase();
  if (!secret || secret.length > 4096 || /[\r\n]/.test(secret)) throw new Error('RecruitOS Supabase service key is invalid.');
  if (!UUID.test(tenant)) throw new Error('RecruitOS tenant ID must be a valid UUID.');
  if (typeof fetchImpl !== 'function') throw new Error('RecruitOS AI-credit fetch implementation is unavailable.');
  async function rpc(name, payload) {
    const response = await fetchImpl(new URL('/rest/v1/rpc/' + name, origin), { method: 'POST', headers: { apikey: secret, Authorization: 'Bearer ' + secret, Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    if (!response?.ok) throw new Error('RecruitOS AI-credit RPC failed (HTTP ' + (Number(response?.status) || 502) + ').');
    try { return await response.json(); } catch { throw new Error('RecruitOS AI-credit RPC returned invalid JSON.'); }
  }
  return Object.freeze({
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
    async readConsent({ actorId, subjectRef = null }) {
      const actor = boundedText(actorId, 'AI consent actor ID', 128);
      const subject = subjectRef == null ? null : boundedText(subjectRef, 'AI consent subject reference', 64);
      if (subject !== null && !UUID.test(subject)) throw new TypeError('AI consent subject reference is invalid.');
      const data = await rpc('recruitos_read_ai_processing_consent', { p_tenant_id: tenant, p_actor_id: actor, p_subject_ref: subject });
      const validStatus = (value) => value && ['missing', 'granted', 'withdrawn'].includes(value.status);
      if (!data || !validStatus(data.tenant)
        || (subject !== null && (!validStatus(data.candidate) || String(data.candidate.subjectRef || '').toLowerCase() !== subject.toLowerCase()))) {
        throw new Error('AI consent read RPC returned an invalid result.');
      }
      return {
        tenant: { status: data.tenant.status, consentVersion: data.tenant.consentVersion || null,
          grantedAt: data.tenant.grantedAt || null, withdrawnAt: data.tenant.withdrawnAt || null, updatedAt: data.tenant.updatedAt || null },
        candidate: subject === null ? null : { subjectRef: subject, status: data.candidate.status,
          consentVersion: data.candidate.consentVersion || null, grantedAt: data.candidate.grantedAt || null,
          withdrawnAt: data.candidate.withdrawnAt || null, updatedAt: data.candidate.updatedAt || null },
      };
    },
    async setConsent({ actorId, scope, subjectRef = null, action, consentVersion, evidenceRef, evidenceRefHash, idempotencyKey, requestHash }) {
      const actor = boundedText(actorId, 'AI consent actor ID', 128);
      const version = boundedText(consentVersion, 'AI consent version', 64);
      const evidence = boundedText(evidenceRef, 'AI consent evidence reference', 128);
      const key = boundedText(idempotencyKey, 'AI consent idempotency key', 128);
      const evidenceHash = boundedText(evidenceRefHash, 'AI consent evidence hash', 64);
      const hash = boundedText(requestHash, 'AI consent request hash', 64);
      const subject = subjectRef == null ? null : boundedText(subjectRef, 'AI consent subject reference', 64);
      if (!['tenant', 'candidate'].includes(scope) || !['grant', 'withdraw'].includes(action)
        || (scope === 'tenant' && subject !== null) || (scope === 'candidate' && (!subject || !UUID.test(subject)))
        || !/^[A-Za-z0-9._:-]{1,64}$/.test(version) || !/^[A-Za-z0-9._:-]{3,128}$/.test(evidence)
        || !/^[A-Za-z0-9._:-]{8,128}$/.test(key) || !/^[0-9a-f]{64}$/.test(evidenceHash) || !/^[0-9a-f]{64}$/.test(hash)) {
        throw new TypeError('AI consent mutation details are invalid.');
      }
      const data = await rpc('recruitos_set_ai_processing_consent', {
        p_tenant_id: tenant, p_actor_id: actor, p_scope: scope, p_subject_ref: subject,
        p_action: action, p_consent_version: version, p_evidence_ref: evidence,
        p_evidence_ref_hash: evidenceHash, p_idempotency_key: key, p_request_hash: hash,
      });
      const expectedStatus = action === 'grant' ? 'granted' : 'withdrawn';
      if (!data || data.allowed !== true || typeof data.duplicate !== 'boolean' || data.status !== expectedStatus
        || data.scope !== scope || String(data.subjectRef || '').toLowerCase() !== String(subject || '').toLowerCase()
        || !UUID.test(String(data.auditReference || '')) || !Number.isFinite(Date.parse(String(data.recordedAt || '')))) {
        throw new Error('AI consent mutation RPC returned an invalid result.');
      }
      return { allowed: true, duplicate: data.duplicate, scope, subjectRef: subject,
        status: expectedStatus, consentVersion: version, auditReference: data.auditReference, recordedAt: data.recordedAt };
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
    async grantAdmin({ actorId, credits, reason, idempotencyKey, expiresAt }) {
      const actor = boundedText(actorId, 'AI credit adjustment actor ID', 128);
      const why = boundedText(reason, 'AI credit adjustment reason', 500);
      const key = boundedText(idempotencyKey, 'AI credit adjustment idempotency key', 128);
      const expiry = boundedText(expiresAt, 'AI credit expiry', 64);
      if (!Number.isSafeInteger(credits) || credits < 1 || credits > 1000000
        || why.length < 3 || !/^[A-Za-z0-9._:-]{8,128}$/.test(key)
        || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(expiry)
        || !Number.isFinite(Date.parse(expiry))) {
        throw new TypeError('Admin AI credit grant details are invalid.');
      }
      const data = await rpc('recruitos_ai_credit_grant_admin', {
        p_tenant_id: tenant, p_actor_id: actor, p_credits: credits,
        p_reason: why, p_idempotency_key: key, p_expires_at: expiry,
      });
      if (!data || data.allowed !== true || typeof data.duplicate !== 'boolean'
        || !UUID.test(String(data.grantEntryId || '')) || data.status !== 'granted'
        || data.credits !== credits || !Number.isFinite(Date.parse(String(data.expiresAt || '')))
        || Date.parse(String(data.expiresAt)) !== Date.parse(expiry)) {
        throw new Error('Admin AI credit grant RPC returned an invalid result.');
      }
      return { allowed: true, duplicate: data.duplicate, status: 'granted',
        grantEntryId: data.grantEntryId, credits, expiresAt: String(data.expiresAt || expiry) };
    },
    async revokeAdmin({ actorId, grantEntryId, credits, reason, idempotencyKey }) {
      const actor = boundedText(actorId, 'AI credit adjustment actor ID', 128);
      const grant = boundedText(grantEntryId, 'AI credit grant ID', 64);
      const why = boundedText(reason, 'AI credit adjustment reason', 500);
      const key = boundedText(idempotencyKey, 'AI credit adjustment idempotency key', 128);
      if (!UUID.test(grant) || !Number.isSafeInteger(credits) || credits < 1 || credits > 1000000
        || why.length < 3 || !/^[A-Za-z0-9._:-]{8,128}$/.test(key)) {
        throw new TypeError('Admin AI credit revocation details are invalid.');
      }
      const data = await rpc('recruitos_ai_credit_revoke_admin', {
        p_tenant_id: tenant, p_actor_id: actor, p_grant_entry_id: grant,
        p_credits: credits, p_reason: why, p_idempotency_key: key,
      });
      if (!data || data.allowed !== true || typeof data.duplicate !== 'boolean'
        || String(data.grantEntryId || '') !== grant || data.status !== 'revoked' || data.credits !== credits) {
        throw new Error('Admin AI credit revocation RPC returned an invalid result.');
      }
      return { allowed: true, duplicate: data.duplicate, status: 'revoked', grantEntryId: grant, credits };
    },
  });
}
