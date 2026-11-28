import { toInterviewPersistenceRows } from '../server/interviewPersistence.js';
import { normalizeRequirementRegistryPage } from '../server/requirementRegistryQuery.js';
import { normalizeRequirementRegistryRecord } from '../server/requirementRegistryDetailQuery.js';
import { buildCandidateWorkflowPayload } from '../server/candidateRegistryPersistence.js';
import { normalizeCandidateRegistryPage } from '../server/candidateRegistryQuery.js';
import { normalizeCandidateRegistryRecord } from '../server/candidateRegistryDetailQuery.js';
import { normalizeInterviewRegistryPage } from '../server/interviewRegistryQuery.js';
import { normalizeInterviewRegistryRecord } from '../server/interviewRegistryDetailQuery.js';
import { normalizePlacementRegistryPage } from '../server/placementRegistryQuery.js';
import { normalizePlacementRegistryRecord } from '../server/placementRegistryDetailQuery.js';
import { normalizeFinanceRegistryPage, normalizeFinanceRegistryRecord } from '../server/financeRegistryQuery.js';
import { normalizeAgreementRegistryPage } from '../server/agreementRegistryQuery.js';
import { normalizeAgreementRegistryRecord } from '../server/agreementRegistryDetailQuery.js';
import { normalizeClientRegistryPage, normalizeClientRegistryRecord } from '../server/clientRegistryQuery.js';
import { normalizeSubmissionRegistryPage } from '../server/submissionRegistryQuery.js';
import { normalizeSubmissionRegistryRecord } from '../server/submissionRegistryDetailQuery.js';
import { normalizePartnerRegistryPage, normalizePartnerRegistryRecord } from '../server/partnerRegistryQuery.js';

const STORE_KEYS = new Set([
  'users',
  'workspace',
  'documents',
  'roles',
  'sessions',
  'audit-events',
  'settings',
]);

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function normalizeProjectUrl(value) {
  let url;
  try {
    url = new URL(String(value || '').trim());
  } catch {
    throw new Error('RecruitOS Supabase URL is invalid.');
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('RecruitOS Supabase URL must be an HTTPS project origin.');
  }
  return url;
}

function validateStoreKey(storeKey) {
  if (!STORE_KEYS.has(storeKey)) throw new Error('Unknown RecruitOS persistence store.');
}

async function assertSuccessful(response) {
  if (!response?.ok) {
    throw new Error(`RecruitOS cloud store request failed (HTTP ${Number(response?.status) || 502}).`);
  }
}

/**
 * Worker-native, tenant-scoped access to RecruitOS workspace_stores.
 * The service-role key stays inside this server-side closure and is never
 * returned, logged, or copied into client-visible response data.
 */
export function createTenantStoreRepository({
  supabaseUrl,
  serviceRoleKey,
  tenantId,
  fetchImpl = globalThis.fetch,
  now = () => new Date(),
}) {
  const projectUrl = normalizeProjectUrl(supabaseUrl);
  const secret = String(serviceRoleKey || '').trim();
  if (!secret) throw new Error('RecruitOS Supabase service key is required.');
  const configuredTenantId = String(tenantId || '').trim();
  if (!UUID_PATTERN.test(configuredTenantId)) throw new Error('RecruitOS tenant ID must be a valid UUID.');
  const tenant = configuredTenantId.toLowerCase();
  if (typeof fetchImpl !== 'function') throw new Error('RecruitOS cloud store fetch implementation is unavailable.');

  async function request(path, init) {
    const response = await fetchImpl(new URL(path, projectUrl), {
      ...init,
      headers: {
        apikey: secret,
        Authorization: `Bearer ${secret}`,
        Accept: 'application/json',
        ...init?.headers,
      },
    });
    await assertSuccessful(response);
    return response;
  }

  return Object.freeze({
    async readStore(storeKey) {
      validateStoreKey(storeKey);
      const url = new URL('/rest/v1/workspace_stores', projectUrl);
      url.searchParams.set('select', 'tenant_id,store_key,payload');
      url.searchParams.set('tenant_id', `eq.${tenant}`);
      url.searchParams.set('store_key', `eq.${storeKey}`);
      const response = await request(url.pathname + url.search, { method: 'GET' });
      let rows;
      try {
        rows = await response.json();
      } catch {
        throw new Error('RecruitOS cloud store returned an invalid response.');
      }
      if (!Array.isArray(rows) || rows.length > 1) throw new Error('RecruitOS cloud store returned an unexpected result.');
      const row = rows[0];
      if (!row) return null;
      if (String(row.tenant_id || '').trim().toLowerCase() !== tenant || row.store_key !== storeKey) {
        throw new Error('RecruitOS cloud store returned a row outside the requested tenant scope.');
      }
      return row.payload ?? null;
    },


    async bootstrapOwner(user) {
      if (!user || typeof user !== 'object' || Array.isArray(user)) throw new Error('RecruitOS owner account is invalid.');
      const response = await request('/rest/v1/rpc/recruitos_bootstrap_workspace_owner', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_tenant_id: tenant, p_user: user }),
      });
      let result;
      try { result = await response.json(); } catch { throw new Error('RecruitOS owner bootstrap returned an invalid response.'); }
      if (!result || typeof result !== 'object' || typeof result.created !== 'boolean' || !Array.isArray(result.users)) {
        throw new Error('RecruitOS owner bootstrap returned an unexpected result.');
      }
      return { created: result.created, reason: result.reason || null, users: result.users };
    },


    async readAiCreditLedger(limit = 10_000) {
      if (!Number.isInteger(limit) || limit < 1 || limit > 10_000) throw new Error('RecruitOS AI credit ledger limit is invalid.');
      const response = await request('/rest/v1/rpc/recruitos_export_ai_credit_ledger', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_tenant_id: tenant, p_limit: limit }),
      });
      let snapshot;
      try { snapshot = await response.json(); } catch { throw new Error('RecruitOS AI credit ledger snapshot is invalid.'); }
      if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)
        || !Number.isSafeInteger(snapshot.total) || snapshot.total < 0 || snapshot.total > limit
        || !Array.isArray(snapshot.entries) || snapshot.entries.length !== snapshot.total) {
        throw new Error('RecruitOS AI credit ledger snapshot is incomplete or exceeds the configured limit.');
      }

      const expectedTenantId = tenant;
      const seenIds = new Set();
      const seenKeys = new Set();
      return snapshot.entries.map((row) => {
        if (!row || typeof row !== 'object' || Array.isArray(row)
          || !UUID_PATTERN.test(String(row.id || ''))
          || !UUID_PATTERN.test(String(row.tenant_id || ''))
          || String(row.tenant_id).toLowerCase() !== expectedTenantId
          || !['included_grant', 'usage', 'refund', 'purchase', 'admin_adjustment', 'expiration'].includes(row.entry_type)
          || !['included', 'purchased', 'admin', 'unmetered'].includes(row.bucket)
          || !Number.isSafeInteger(row.credits_delta) || row.credits_delta === 0
          || !/^\d{4}-(0[1-9]|1[0-2])$/.test(String(row.month || ''))
          || typeof row.idempotency_key !== 'string' || !row.idempotency_key.trim()
          || row.idempotency_key.length > 128
          || !Number.isFinite(Date.parse(row.created_at))
          || (row.expires_at !== null && row.expires_at !== undefined && !Number.isFinite(Date.parse(row.expires_at)))
          || (row.task !== null && row.task !== undefined && typeof row.task !== 'string')
          || (row.reference_id !== null && row.reference_id !== undefined && typeof row.reference_id !== 'string')
          || (row.reason !== null && row.reason !== undefined && (typeof row.reason !== 'string' || row.reason.length > 300))
          || (row.actor_id !== null && row.actor_id !== undefined && typeof row.actor_id !== 'string')
          || seenIds.has(row.id)
          || seenKeys.has(row.idempotency_key)) {
          throw new Error('RecruitOS AI credit ledger snapshot contains an invalid or cross-tenant entry.');
        }
        seenIds.add(row.id);
        seenKeys.add(row.idempotency_key);
        return {
          id: row.id,
          type: row.entry_type,
          bucket: row.bucket,
          creditsDelta: row.credits_delta,
          month: row.month,
          ...(row.task ? { task: row.task } : {}),
          idempotencyKey: row.idempotency_key,
          ...(row.reference_id ? { referenceId: row.reference_id } : {}),
          ...(row.reason ? { reason: row.reason } : {}),
          ...(row.actor_id ? { actorId: row.actor_id } : {}),
          createdAt: row.created_at,
          ...(row.expires_at ? { expiresAt: row.expires_at } : {}),
        };
      });
    },

    async importAiCreditLedger(entries) {
      if (!Array.isArray(entries) || entries.length > 10_000) throw new Error('RecruitOS AI credit ledger backup is invalid.');
      const seenKeys = new Set();
      const rows = entries.map((entry) => {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)
          || !UUID_PATTERN.test(String(entry.id || ''))
          || !['included_grant', 'usage', 'refund', 'purchase', 'admin_adjustment', 'expiration'].includes(entry.type)
          || !['included', 'purchased', 'admin', 'unmetered'].includes(entry.bucket)
          || !Number.isInteger(entry.creditsDelta) || entry.creditsDelta === 0
          || !/^\d{4}-(0[1-9]|1[0-2])$/.test(String(entry.month || ''))
          || typeof entry.idempotencyKey !== 'string' || !entry.idempotencyKey.trim()
          || entry.idempotencyKey.length > 128
          || seenKeys.has(entry.idempotencyKey)
          || (entry.task !== undefined && typeof entry.task !== 'string')
          || (entry.referenceId !== undefined && typeof entry.referenceId !== 'string')
          || (entry.reason !== undefined && (typeof entry.reason !== 'string' || entry.reason.length > 300))
          || (entry.actorId !== undefined && entry.actorId !== null && typeof entry.actorId !== 'string')
          || (entry.createdAt !== undefined && !Number.isFinite(Date.parse(entry.createdAt)))
          || (entry.expiresAt !== undefined && entry.expiresAt !== null && !Number.isFinite(Date.parse(entry.expiresAt)))) {
          throw new Error('RecruitOS AI credit ledger backup is invalid.');
        }
        seenKeys.add(entry.idempotencyKey);
        return {
          entry_type: entry.type,
          bucket: entry.bucket,
          credits_delta: entry.creditsDelta,
          month: entry.month,
          task: entry.task || null,
          idempotency_key: entry.idempotencyKey,
          reference_id: entry.referenceId || null,
          reason: entry.reason || null,
          actor_id: entry.actorId || null,
          created_at: entry.createdAt || null,
          expires_at: entry.expiresAt || null,
        };
      });
      const response = await request('/rest/v1/rpc/recruitos_import_ai_credit_ledger', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_tenant_id: tenant, p_entries: rows }),
      });
      let result;
      try { result = await response.json(); } catch { throw new Error('RecruitOS AI credit ledger import result is invalid.'); }
      if (!result || typeof result !== 'object'
        || !Number.isInteger(result.imported) || result.imported < 0
        || !Number.isInteger(result.skipped) || result.skipped < 0
        || result.imported + result.skipped !== rows.length) {
        throw new Error('RecruitOS AI credit ledger import result is invalid.');
      }
      return { imported: result.imported, skipped: result.skipped };
    },

    async replaceUsers(expectedUsers, users) {
      if (!Array.isArray(expectedUsers) || !Array.isArray(users)) throw new Error('RecruitOS user collections must be arrays.');
      const response = await request('/rest/v1/rpc/recruitos_replace_workspace_users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_tenant_id: tenant, p_expected_users: expectedUsers, p_users: users }),
      });
      let result;
      try { result = await response.json(); } catch { throw new Error('RecruitOS user update returned an invalid response.'); }
      if (!result || typeof result.saved !== 'boolean') throw new Error('RecruitOS user update returned an unexpected result.');
      return { saved: result.saved, reason: result.reason || null };
    },

    async replaceUsersWithAudit(expectedUsers, users, auditEvents) {
      if (!Array.isArray(expectedUsers) || !Array.isArray(users) || !Array.isArray(auditEvents) || auditEvents.length !== 1) {
        throw new Error('RecruitOS atomic user/audit payload is invalid.');
      }
      const actorId = String(auditEvents[0]?.actorId || '').trim().toLowerCase();
      if (!UUID_PATTERN.test(actorId)) throw new Error('RecruitOS audit actor ID is invalid.');
      const response = await request('/rest/v1/rpc/recruitos_replace_workspace_users_with_audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          p_tenant_id: tenant,
          p_actor_id: actorId,
          p_expected_users: expectedUsers,
          p_users: users,
          p_audit_events: auditEvents,
        }),
      });
      let result;
      try { result = await response.json(); } catch { throw new Error('RecruitOS atomic user/audit update returned an invalid response.'); }
      if (!result || typeof result.saved !== 'boolean') throw new Error('RecruitOS atomic user/audit update returned an unexpected result.');
      return { saved: result.saved, reason: result.reason || null };
    },

    async replaceRolesWithAudit(expectedRoles, roles, auditEvents) {
      if (!Array.isArray(expectedRoles) || !Array.isArray(roles) || !Array.isArray(auditEvents) || auditEvents.length !== 1) {
        throw new Error('RecruitOS atomic role/audit payload is invalid.');
      }
      const actorId = String(auditEvents[0]?.actorId || '').trim().toLowerCase();
      if (!UUID_PATTERN.test(actorId)) throw new Error('RecruitOS audit actor ID is invalid.');
      const response = await request('/rest/v1/rpc/recruitos_replace_workspace_roles_with_audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          p_tenant_id: tenant,
          p_actor_id: actorId,
          p_expected_roles: expectedRoles,
          p_roles: roles,
          p_audit_events: auditEvents,
        }),
      });
      let result;
      try { result = await response.json(); } catch { throw new Error('RecruitOS atomic role/audit update returned an invalid response.'); }
      if (!result || typeof result.saved !== 'boolean') throw new Error('RecruitOS atomic role/audit update returned an unexpected result.');
      return { saved: result.saved, reason: result.reason || null };
    },

    async replaceSettingsWithAudit(expectedSettings, settings, auditEvents) {
      const isRecord = (value) => value && typeof value === 'object' && !Array.isArray(value);
      if (!isRecord(expectedSettings) || !isRecord(settings)
        || !Array.isArray(auditEvents) || auditEvents.length !== 1) {
        throw new Error('RecruitOS atomic settings/audit payload is invalid.');
      }
      const actorId = String(auditEvents[0]?.actorId || '').trim().toLowerCase();
      if (!UUID_PATTERN.test(actorId)) throw new Error('RecruitOS settings audit actor ID is invalid.');
      const response = await request('/rest/v1/rpc/recruitos_replace_workspace_settings_with_audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          p_tenant_id: tenant,
          p_actor_id: actorId,
          p_expected_settings: expectedSettings,
          p_settings: settings,
          p_audit_events: auditEvents,
        }),
      });
      let result;
      try { result = await response.json(); } catch { throw new Error('RecruitOS atomic settings/audit update returned an invalid response.'); }
      if (!result || typeof result.saved !== 'boolean') throw new Error('RecruitOS atomic settings/audit update returned an unexpected result.');
      return { saved: result.saved, reason: result.reason || null };
    },

    async replaceWorkspaceWithAudit(expectedWorkspace, workspace, auditEvents, actorId, actorRoleId) {
      const isRecord = (value) => value && typeof value === 'object' && !Array.isArray(value);
      const normalizedActorId = String(actorId || '').trim().toLowerCase();
      const normalizedRoleId = String(actorRoleId || '').trim();
      if (!(expectedWorkspace === null || isRecord(expectedWorkspace))
        || !isRecord(workspace)
        || !Array.isArray(auditEvents) || auditEvents.length > 5000
        || !UUID_PATTERN.test(normalizedActorId)
        || !normalizedRoleId || normalizedRoleId.length > 128
        || auditEvents.some((event) => !event || typeof event !== 'object' || Array.isArray(event)
          || String(event.actorId || '').trim().toLowerCase() !== normalizedActorId)) {
        throw new Error('RecruitOS atomic workspace/audit payload is invalid.');
      }
      const response = await request('/rest/v1/rpc/recruitos_replace_workspace_with_audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          p_tenant_id: tenant,
          p_actor_id: normalizedActorId,
          p_actor_role_id: normalizedRoleId,
          p_expected_workspace: expectedWorkspace,
          p_workspace: workspace,
          p_audit_events: auditEvents,
        }),
      });
      let result;
      try { result = await response.json(); } catch { throw new Error('RecruitOS atomic workspace/audit update returned an invalid response.'); }
      if (!result || typeof result.saved !== 'boolean') throw new Error('RecruitOS atomic workspace/audit update returned an unexpected result.');
      return { saved: result.saved, reason: result.reason || null, changed: result.changed === true };
    },

    async recordCandidatePipeline({
      expectedWorkspace, workspace, auditEvents, submissions = [], pipelineEvents = [],
      candidateRows = [], candidateSkills = [], candidateEmployments = [],
      candidateEducation = [], candidateEvents = [],
    }) {
      const payload = buildCandidateWorkflowPayload({
        tenantId: tenant, expectedWorkspace, workspace, auditEvents, submissions, pipelineEvents,
        candidateRows, candidateSkills, candidateEmployments, candidateEducation, candidateEvents,
      });
      const response = await request('/rest/v1/rpc/recruitos_record_candidate_workflow', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      let result;
      try { result = await response.json(); } catch { throw new Error('RecruitOS candidate workflow RPC returned an invalid response.'); }
      if (!result || typeof result.saved !== 'boolean') throw new Error('RecruitOS candidate workflow RPC returned an unexpected result.');
      return { saved: result.saved, reason: result.reason || null, duplicate: result.duplicate === true };
    },

    async recordRecruitmentWorkflow({ expectedWorkspace, workspace, auditEvents, submissions = [], pipelineEvents = [], interviews, interviewEvents }) {
      if (!workspace || typeof workspace !== 'object' || !Array.isArray(auditEvents)
        || !Array.isArray(submissions) || !Array.isArray(pipelineEvents)) {
        throw new Error('RecruitOS recruitment transaction is invalid.');
      }
      const submissionRows = submissions.map((row) => ({
        submission_id: row.submissionId,
        candidate_record_id: row.candidateRecordId,
        requirement_record_id: row.requirementRecordId,
        client_record_id: row.clientRecordId,
        recruiter_id: row.recruiterId,
        vendor_id: row.vendorId,
        source: row.source,
        stage: row.stage,
        notes: row.notes,
        submitted_at: row.submittedAt,
        created_at: row.createdAt,
        created_by: row.createdBy,
        created_by_name: row.createdByName,
        updated_at: row.updatedAt,
        updated_by: row.updatedBy,
        updated_by_name: row.updatedByName,
        version: row.version,
        server_created: row.serverCreated === true,
      }));
      const pipelineEventRows = pipelineEvents.map((row) => ({
        event_id: row.id,
        submission_id: row.submissionId,
        candidate_record_id: row.candidateId,
        requirement_record_id: row.requirementId,
        client_record_id: row.clientId || null,
        from_stage: row.fromStage || null,
        to_stage: row.stage,
        action: row.action,
        actor_id: row.actorId,
        actor_name: row.actorName,
        notes: row.notes || '',
        occurred_at: row.at,
      }));
      const { interviewRows, interviewEventRows } = toInterviewPersistenceRows({ interviews, events: interviewEvents });
      const response = await request('/rest/v1/rpc/recruitos_record_recruitment_workflow', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          p_tenant_id: tenant,
          p_expected_workspace: expectedWorkspace,
          p_workspace: workspace,
          p_audit_events: auditEvents,
          p_submissions: submissionRows,
          p_pipeline_events: pipelineEventRows,
          p_interviews: interviewRows,
          p_interview_events: interviewEventRows,
        }),
      });
      let result;
      try { result = await response.json(); } catch { throw new Error('RecruitOS recruitment RPC returned an invalid response.'); }
      if (!result || typeof result.saved !== 'boolean') throw new Error('RecruitOS recruitment RPC returned an unexpected result.');
      return { saved: result.saved, reason: result.reason || null, duplicate: result.duplicate === true };
    },

    async recordPlacementWorkflow({
      expectedWorkspace, workspace, auditEvents, submissions = [], pipelineEvents = [],
      interviews = [], interviewEvents = [], placementRows = [], offerDocumentRows = [],
      offerDocumentEvents = [], guaranteeRows = [], guaranteeEvents = [], deletedPlacementIds = [],
      incentiveRows = [], incentiveEvents = [],
    }) {
      const arrays = [auditEvents, submissions, pipelineEvents, interviews, interviewEvents, placementRows,
        offerDocumentRows, offerDocumentEvents, guaranteeRows, guaranteeEvents, deletedPlacementIds, incentiveRows, incentiveEvents];
      if (!workspace || typeof workspace !== 'object' || Array.isArray(workspace) || arrays.some((value) => !Array.isArray(value))) {
        throw new Error('RecruitOS placement transaction payload is invalid.');
      }
      const submissionRows = submissions.map((row) => ({
        submission_id: row.submissionId,
        candidate_record_id: row.candidateRecordId,
        requirement_record_id: row.requirementRecordId,
        client_record_id: row.clientRecordId,
        recruiter_id: row.recruiterId,
        vendor_id: row.vendorId,
        source: row.source,
        stage: row.stage,
        notes: row.notes,
        submitted_at: row.submittedAt,
        created_at: row.createdAt,
        created_by: row.createdBy,
        created_by_name: row.createdByName,
        updated_at: row.updatedAt,
        updated_by: row.updatedBy,
        updated_by_name: row.updatedByName,
        version: row.version,
        server_created: row.serverCreated === true,
      }));
      const pipelineEventRows = pipelineEvents.map((row) => ({
        event_id: row.id,
        submission_id: row.submissionId,
        candidate_record_id: row.candidateId,
        requirement_record_id: row.requirementId,
        client_record_id: row.clientId || null,
        from_stage: row.fromStage || null,
        to_stage: row.stage,
        action: row.action,
        actor_id: row.actorId,
        actor_name: row.actorName,
        notes: row.notes || '',
        occurred_at: row.at,
      }));
      if (interviews.length && !interviewEvents.length) throw new Error('RecruitOS interview event payload is incomplete.');
      if (incentiveRows.length !== incentiveEvents.length) throw new Error('RecruitOS recruiter incentive event payload is incomplete.');
      const { interviewRows, interviewEventRows } = interviewEvents.length
        ? toInterviewPersistenceRows({ interviews, events: interviewEvents })
        : { interviewRows: [], interviewEventRows: [] };
      const response = await request('/rest/v1/rpc/recruitos_record_placement_workflow', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          p_tenant_id: tenant,
          p_expected_workspace: expectedWorkspace,
          p_workspace: workspace,
          p_audit_events: auditEvents,
          p_submissions: submissionRows,
          p_pipeline_events: pipelineEventRows,
          p_interviews: interviewRows,
          p_interview_events: interviewEventRows,
          p_placements: placementRows,
          p_offer_documents: offerDocumentRows,
          p_offer_document_events: offerDocumentEvents,
          p_guarantees: guaranteeRows,
          p_guarantee_events: guaranteeEvents,
          p_deleted_placement_ids: deletedPlacementIds,
          p_recruiter_incentives: incentiveRows,
          p_recruiter_incentive_events: incentiveEvents,
        }),
      });
      let result;
      try { result = await response.json(); } catch { throw new Error('RecruitOS placement workflow RPC returned an invalid response.'); }
      if (!result || typeof result.saved !== 'boolean') throw new Error('RecruitOS placement workflow RPC returned an unexpected result.');
      return { saved: result.saved, reason: result.reason || null, duplicate: result.duplicate === true };
    },

    async listCandidateRegistry(query) {
      if (!query || typeof query !== 'object'
        || !Number.isInteger(query.page) || query.page < 1
        || !Number.isInteger(query.pageSize) || query.pageSize < 1 || query.pageSize > 50
        || !Number.isInteger(query.offset) || query.offset < 0 || query.offset > 500000
        || String(query.query || '').length > 120) {
        throw new Error('RecruitOS candidate registry query is invalid.');
      }
      const response = await request('/rest/v1/rpc/recruitos_list_candidate_registry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          p_tenant_id: tenant,
          p_query: String(query.query || ''),
          p_status: query.status || null,
          p_recruiter_id: query.recruiterId || null,
          p_vendor_id: query.vendorId || null,
          p_limit: query.pageSize,
          p_offset: query.offset,
        }),
      });
      let result;
      try { result = await response.json(); } catch { throw new Error('RecruitOS candidate registry returned an invalid response.'); }
      return normalizeCandidateRegistryPage(result, query);
    },

    async getCandidateRegistryRecord(recordId, options = {}) {
      const id = String(recordId ?? '');
      if (!id || id.length > 128 || id !== id.trim()
        || [...id].some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)
        || options == null || typeof options !== 'object' || Array.isArray(options)
        || Object.keys(options).some((key) => key !== 'includePii')
        || (options.includePii !== undefined && typeof options.includePii !== 'boolean')) {
        throw new Error('RecruitOS candidate detail query is invalid.');
      }
      const includePii = options.includePii === true;
      const response = await request('/rest/v1/rpc/recruitos_get_candidate_registry_record', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_tenant_id: tenant, p_record_id: id, p_include_pii: includePii }),
      });
      let result;
      try { result = await response.json(); } catch { throw new Error('RecruitOS candidate detail registry returned an invalid response.'); }
      return normalizeCandidateRegistryRecord(result, { includePii });
    },

    async listSubmissionRegistry(query) {
      if (!query || typeof query !== 'object'
        || !Number.isInteger(query.page) || query.page < 1
        || !Number.isInteger(query.pageSize) || query.pageSize < 1 || query.pageSize > 50
        || !Number.isInteger(query.offset) || query.offset < 0 || query.offset > 500000
        || ['clientId', 'requirementId', 'candidateId', 'recruiterId', 'vendorId']
          .some((key) => String(query[key] || '').length > 128)) {
        throw new Error('RecruitOS submission registry query is invalid.');
      }
      const response = await request('/rest/v1/rpc/recruitos_list_submission_registry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          p_tenant_id: tenant,
          p_status: query.status || null,
          p_client_id: query.clientId || null,
          p_requirement_id: query.requirementId || null,
          p_candidate_id: query.candidateId || null,
          p_recruiter_id: query.recruiterId || null,
          p_vendor_id: query.vendorId || null,
          p_limit: query.pageSize,
          p_offset: query.offset,
        }),
      });
      let result;
      try { result = await response.json(); } catch { throw new Error('RecruitOS submission registry returned an invalid response.'); }
      return normalizeSubmissionRegistryPage(result, query);
    },

    async getSubmissionRegistryRecord(recordId, options = {}) {
      const id = String(recordId ?? '');
      if (!id || id.length > 128 || id !== id.trim() || id.includes('/') || id.includes('\\')
        || [...id].some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)
        || options == null || typeof options !== 'object' || Array.isArray(options)
        || Object.keys(options).some((key) => key !== 'includeCandidatePii')
        || (options.includeCandidatePii !== undefined && typeof options.includeCandidatePii !== 'boolean')) {
        throw new Error('RecruitOS submission detail query is invalid.');
      }
      const includeCandidatePii = options.includeCandidatePii === true;
      const response = await request('/rest/v1/rpc/recruitos_get_submission_registry_record', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          p_tenant_id: tenant,
          p_record_id: id,
          p_include_candidate_pii: includeCandidatePii,
        }),
      });
      let result;
      try { result = await response.json(); } catch { throw new Error('RecruitOS submission detail registry returned an invalid response.'); }
      return normalizeSubmissionRegistryRecord(result, { includeCandidatePii });
    },

    async listClientRegistry(query) {
      if (!query || typeof query !== 'object'
        || !Number.isInteger(query.page) || query.page < 1
        || !Number.isInteger(query.pageSize) || query.pageSize < 1 || query.pageSize > 50
        || !Number.isInteger(query.offset) || query.offset < 0 || query.offset > 500000
        || String(query.query || '').length > 120
        || String(query.ownerId || '').length > 128) {
        throw new Error('RecruitOS client registry query is invalid.');
      }
      const response = await request('/rest/v1/rpc/recruitos_list_client_registry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          p_tenant_id: tenant,
          p_query: String(query.query || ''),
          p_status: query.status || null,
          p_lead_stage: query.leadStage || null,
          p_owner_id: query.ownerId || null,
          p_follow_up_from: query.followUpFrom || null,
          p_follow_up_to: query.followUpTo || null,
          p_limit: query.pageSize,
          p_offset: query.offset,
        }),
      });
      let result;
      try { result = await response.json(); } catch { throw new Error('RecruitOS client registry returned an invalid response.'); }
      return normalizeClientRegistryPage(result, query);
    },

    async getClientRegistryRecord(recordId) {
      const id = String(recordId ?? '');
      if (!id || id.length > 120 || id !== id.trim() || [...id].some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)) {
        throw new Error('RecruitOS client detail query is invalid.');
      }
      const response = await request('/rest/v1/rpc/recruitos_get_client_registry_record', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_tenant_id: tenant, p_record_id: id }),
      });
      let result;
      try { result = await response.json(); } catch { throw new Error('RecruitOS client detail returned an invalid response.'); }
      return normalizeClientRegistryRecord(result);
    },

    async listRequirementRegistry(query) {
      if (!query || typeof query !== 'object'
        || !Number.isInteger(query.page) || query.page < 1
        || !Number.isInteger(query.pageSize) || query.pageSize < 1 || query.pageSize > 50
        || !Number.isInteger(query.offset) || query.offset < 0 || query.offset > 500000
        || String(query.query || '').length > 120) {
        throw new Error('RecruitOS requirement registry query is invalid.');
      }
      const response = await request('/rest/v1/rpc/recruitos_list_requirement_registry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          p_tenant_id: tenant,
          p_query: String(query.query || ''),
          p_status: query.status || null,
          p_priority: query.priority || null,
          p_client_id: query.clientId || null,
          p_recruiter_id: query.recruiterId || null,
          p_account_manager_id: query.accountManagerId || null,
          p_due_from: query.dueFrom || null,
          p_due_to: query.dueTo || null,
          p_limit: query.pageSize,
          p_offset: query.offset,
        }),
      });
      let result;
      try { result = await response.json(); } catch { throw new Error('RecruitOS requirement registry returned an invalid response.'); }
      return normalizeRequirementRegistryPage(result, query);
    },

    async getRequirementRegistryRecord(recordId) {
      const id = String(recordId ?? '');
      if (!id || id.length > 120 || id !== id.trim()
        || [...id].some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)) {
        throw new Error('RecruitOS requirement detail query is invalid.');
      }
      const response = await request('/rest/v1/rpc/recruitos_get_requirement_registry_record', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_tenant_id: tenant, p_record_id: id }),
      });
      let result;
      try { result = await response.json(); } catch { throw new Error('RecruitOS requirement detail returned an invalid response.'); }
      return normalizeRequirementRegistryRecord(result);
    },

    async listInterviewRegistry(query) {
      if (!query || typeof query !== 'object'
        || !Number.isInteger(query.page) || query.page < 1
        || !Number.isInteger(query.pageSize) || query.pageSize < 1 || query.pageSize > 50
        || !Number.isInteger(query.offset) || query.offset < 0 || query.offset > 500000
        || String(query.query || '').length > 120) {
        throw new Error('RecruitOS interview registry query is invalid.');
      }
      const response = await request('/rest/v1/rpc/recruitos_list_interview_registry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          p_tenant_id: tenant,
          p_query: String(query.query || ''),
          p_status: query.status || null,
          p_outcome: query.outcome || null,
          p_interview_type: query.type || null,
          p_candidate_id: query.candidateId || null,
          p_requirement_id: query.requirementId || null,
          p_interviewer: query.interviewer || null,
          p_date_from: query.dateFrom || null,
          p_date_to: query.dateTo || null,
          p_limit: query.pageSize,
          p_offset: query.offset,
        }),
      });
      let result;
      try { result = await response.json(); } catch { throw new Error('RecruitOS interview registry returned an invalid response.'); }
      return normalizeInterviewRegistryPage(result, query);
    },

    async getInterviewRegistryRecord(recordId, options = {}) {
      const id = String(recordId ?? '');
      if (!id || id.length > 100 || id !== id.trim() || id.includes('/') || id.includes('\\')
        || [...id].some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)
        || options == null || typeof options !== 'object' || Array.isArray(options)
        || Object.keys(options).some((key) => key !== 'includeCandidatePii')
        || (options.includeCandidatePii !== undefined && typeof options.includeCandidatePii !== 'boolean')) {
        throw new Error('RecruitOS interview detail query is invalid.');
      }
      const includeCandidatePii = options.includeCandidatePii === true;
      const response = await request('/rest/v1/rpc/recruitos_get_interview_registry_record', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          p_tenant_id: tenant,
          p_record_id: id,
          p_include_candidate_pii: includeCandidatePii,
        }),
      });
      let result;
      try { result = await response.json(); } catch { throw new Error('RecruitOS interview detail registry returned an invalid response.'); }
      return normalizeInterviewRegistryRecord(result, { includeCandidatePii });
    },

    async listPlacementRegistry(query) {
      if (!query || typeof query !== 'object'
        || !Number.isInteger(query.page) || query.page < 1
        || !Number.isInteger(query.pageSize) || query.pageSize < 1 || query.pageSize > 50
        || !Number.isInteger(query.offset) || query.offset < 0 || query.offset > 500000
        || String(query.query || '').length > 120) {
        throw new Error('RecruitOS placement registry query is invalid.');
      }
      const response = await request('/rest/v1/rpc/recruitos_list_placement_registry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          p_tenant_id: tenant,
          p_query: String(query.query || ''),
          p_status: query.status || null,
          p_case_status: query.caseStatus || null,
          p_candidate_id: query.candidateId || null,
          p_client_id: query.clientId || null,
          p_requirement_id: query.requirementId || null,
          p_recruiter_id: query.recruiterId || null,
          p_vendor_id: query.vendorId || null,
          p_date_from: query.dateFrom || null,
          p_date_to: query.dateTo || null,
          p_limit: query.pageSize,
          p_offset: query.offset,
        }),
      });
      let result;
      try { result = await response.json(); } catch { throw new Error('RecruitOS placement registry returned an invalid response.'); }
      return normalizePlacementRegistryPage(result, query);
    },

    async getPlacementRegistryRecord(recordId, options = {}) {
      const id = String(recordId ?? '');
      if (!id || id.length > 100 || id !== id.trim() || id.includes('/') || id.includes('\\')
        || [...id].some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)
        || options == null || typeof options !== 'object' || Array.isArray(options)
        || Object.keys(options).some((key) => key !== 'includeCandidatePii')
        || (options.includeCandidatePii !== undefined && typeof options.includeCandidatePii !== 'boolean')) {
        throw new Error('RecruitOS placement detail query is invalid.');
      }
      const includeCandidatePii = options.includeCandidatePii === true;
      const response = await request('/rest/v1/rpc/recruitos_get_placement_registry_record', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          p_tenant_id: tenant,
          p_placement_id: id,
          p_include_candidate_pii: includeCandidatePii,
        }),
      });
      let result;
      try { result = await response.json(); } catch { throw new Error('RecruitOS placement detail registry returned an invalid response.'); }
      return normalizePlacementRegistryRecord(result, { includeCandidatePii });
    },

    async listAgreementRegistry(query) {
      if (!query || typeof query !== 'object'
        || !Number.isInteger(query.page) || query.page < 1
        || !Number.isInteger(query.pageSize) || query.pageSize < 1 || query.pageSize > 50
        || !Number.isInteger(query.offset) || query.offset < 0 || query.offset > 500000
        || String(query.query || '').length > 120
        || String(query.clientId || '').length > 128) {
        throw new Error('RecruitOS agreement registry query is invalid.');
      }
      const response = await request('/rest/v1/rpc/recruitos_list_agreement_registry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          p_tenant_id: tenant,
          p_query: String(query.query || ''),
          p_status: query.status || null,
          p_type: query.type || null,
          p_client_id: query.clientId || null,
          p_effective_from: query.effectiveFrom || null,
          p_effective_to: query.effectiveTo || null,
          p_expiry_from: query.expiryFrom || null,
          p_expiry_to: query.expiryTo || null,
          p_limit: query.pageSize,
          p_offset: query.offset,
        }),
      });
      let result;
      try { result = await response.json(); } catch { throw new Error('RecruitOS agreement registry returned an invalid response.'); }
      return normalizeAgreementRegistryPage(result, query);
    },

    async getAgreementRegistryRecord(recordId) {
      const id = String(recordId ?? '');
      if (!id || id.length > 120 || id !== id.trim() || id.includes('/') || id.includes('\\')
        || [...id].some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)) {
        throw new Error('RecruitOS agreement detail query is invalid.');
      }
      const response = await request('/rest/v1/rpc/recruitos_get_agreement_registry_record', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          p_tenant_id: tenant,
          p_agreement_id: id,
        }),
      });
      let result;
      try { result = await response.json(); } catch { throw new Error('RecruitOS agreement detail returned an invalid response.'); }
      return normalizeAgreementRegistryRecord(result);
    },

    async listFinanceRegistry(query) {
      if (!query || typeof query !== 'object'
        || !['invoices', 'collections'].includes(query.view)
        || !Number.isInteger(query.page) || query.page < 1
        || !Number.isInteger(query.pageSize) || query.pageSize < 1 || query.pageSize > 50
        || !Number.isInteger(query.offset) || query.offset < 0 || query.offset > 500000
        || String(query.query || '').length > 120
        || ['clientId', 'invoiceId', 'agreementId', 'candidateId', 'ownerId', 'owner'].some((key) => String(query[key] || '').length > 128)) {
        throw new Error('RecruitOS finance registry query is invalid.');
      }
      const response = await request('/rest/v1/rpc/recruitos_list_finance_workspace_registry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          p_tenant_id: tenant,
          p_view: query.view,
          p_query: String(query.query || ''),
          p_status: query.status || null,
          p_client_id: query.clientId || null,
          p_invoice_id: query.invoiceId || null,
          p_agreement_id: query.agreementId || null,
          p_candidate_id: query.candidateId || null,
          p_owner_id: query.ownerId || null,
          p_owner: query.owner || null,
          p_date_from: query.dateFrom || null,
          p_date_to: query.dateTo || null,
          p_follow_up_from: query.followUpFrom || null,
          p_follow_up_to: query.followUpTo || null,
          p_limit: query.pageSize,
          p_offset: query.offset,
        }),
      });
      let result;
      try { result = await response.json(); } catch { throw new Error('RecruitOS finance registry returned an invalid response.'); }
      return normalizeFinanceRegistryPage(result, query);
    },

    async getFinanceRegistryRecord(view, recordId) {
      const id = String(recordId ?? '');
      if (!['invoices','collections'].includes(view) || !id || id.length > 128 || id !== id.trim()
        || id.includes('/') || id.includes('\\')
        || [...id].some((character)=>character.charCodeAt(0)<32 || character.charCodeAt(0)===127)) {
        throw new Error('RecruitOS finance detail query is invalid.');
      }
      const response = await request('/rest/v1/rpc/recruitos_get_finance_workspace_record', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({p_tenant_id:tenant,p_view:view,p_record_id:id}),
      });
      let result;
      try { result=await response.json(); } catch { throw new Error('RecruitOS finance detail returned an invalid response.'); }
      return normalizeFinanceRegistryRecord(result,view,id);
    },

    async listPartnerRegistry(query) {
      if (!query || typeof query !== 'object'
        || !['recruiters', 'vendors'].includes(query.view)
        || !Number.isInteger(query.page) || query.page < 1 || query.page > 10_000
        || !Number.isInteger(query.pageSize) || query.pageSize < 1 || query.pageSize > 50
        || !Number.isInteger(query.offset) || query.offset < 0 || query.offset > 500_000
        || query.offset !== (query.page - 1) * query.pageSize
        || String(query.query || '').length > 120
        || String(query.status || '').length > 64) {
        throw new Error('RecruitOS partner registry query is invalid.');
      }
      const response = await request('/rest/v1/rpc/recruitos_list_partner_workspace_registry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          p_tenant_id: tenant,
          p_view: query.view,
          p_query: String(query.query || ''),
          p_status: query.status || null,
          p_limit: query.pageSize,
          p_offset: query.offset,
        }),
      });
      let result;
      try { result = await response.json(); } catch { throw new Error('RecruitOS partner registry returned an invalid response.'); }
      return normalizePartnerRegistryPage(result, query);
    },

    async getPartnerRegistryRecord(view, recordId) {
      const id = String(recordId ?? '');
      if (!['recruiters', 'vendors'].includes(view)
        || !id || id.length > 128 || id !== id.trim()) {
        throw new Error('RecruitOS partner detail query is invalid.');
      }
      const response = await request('/rest/v1/rpc/recruitos_get_partner_workspace_record', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          p_tenant_id: tenant,
          p_view: view,
          p_record_id: id,
        }),
      });
      let result;
      try { result = await response.json(); } catch { throw new Error('RecruitOS partner detail returned an invalid response.'); }
      return normalizePartnerRegistryRecord(result, view);
    },

    async writeStore(storeKey, payload) {
      validateStoreKey(storeKey);
      const url = new URL('/rest/v1/workspace_stores', projectUrl);
      url.searchParams.set('on_conflict', 'tenant_id,store_key');
      const body = JSON.stringify([{
        tenant_id: tenant,
        store_key: storeKey,
        payload,
        updated_at: now().toISOString(),
      }]);
      await request(url.pathname + url.search, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates,return=minimal',
        },
        body,
      });
    },
  });
}

export { STORE_KEYS };
