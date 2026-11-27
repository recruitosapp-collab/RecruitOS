import { createClient } from '@supabase/supabase-js'
import { normalizeAiCreditReservationInput, normalizeAiCreditReservationResult, normalizeAiCreditSettlementResult } from './aiCreditReservation.js'
import { toInterviewPersistenceRows } from './interviewPersistence.js'
import { basename, resolve } from 'node:path'

const defaultTenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218'
const storeKeyByFileName = new Map([
  ['users.json', 'users'],
  ['workspace.json', 'workspace'],
  ['documents.json', 'documents'],
  ['roles.json', 'roles'],
  ['sessions.json', 'sessions'],
  ['audit-events.json', 'audit-events'],
  ['settings.json', 'settings'],
])

const projectUrl = process.env.SUPABASE_URL?.trim()
const secretKey = process.env.SUPABASE_SECRET_KEY?.trim()
export const tenantId = process.env.RECRUITOS_TENANT_ID?.trim() || defaultTenantId
export const privateDocumentsBucket = process.env.RECRUITOS_PRIVATE_DOCUMENTS_BUCKET?.trim() || 'recruitos-private-documents'
export const cloudPersistenceEnabled = Boolean(projectUrl && secretKey)

if (process.env.NODE_ENV === 'production' && !cloudPersistenceEnabled) {
  throw new Error('Production requires SUPABASE_URL and SUPABASE_SECRET_KEY; local file persistence is disabled.')
}
if (process.env.NODE_ENV === 'production' && !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(tenantId)) {
  throw new Error('RECRUITOS_TENANT_ID must be a valid UUID.')
}

export const supabase = cloudPersistenceEnabled
  ? createClient(projectUrl, secretKey, { auth: { autoRefreshToken: false, persistSession: false } })
  : null

export function storeKeyForFile(filePath) {
  const key = storeKeyByFileName.get(basename(resolve(filePath)))
  if (!key) throw new Error('Unknown RecruitOS persistence store.')
  return key
}

export async function readCloudStore(filePath) {
  const storeKey = storeKeyForFile(filePath)
  const { data, error } = await supabase
    .from('workspace_stores')
    .select('payload')
    .eq('tenant_id', tenantId)
    .eq('store_key', storeKey)
    .maybeSingle()
  if (error) throw new Error(`Could not read RecruitOS cloud store (${storeKey}): ${error.message}`)
  return data?.payload ?? null
}

export async function bootstrapCloudWorkspaceOwner(user) {
  if (!cloudPersistenceEnabled) throw new Error('Atomic owner setup requires cloud persistence.')
  const { data, error } = await supabase.rpc('recruitos_bootstrap_workspace_owner', {
    p_tenant_id: tenantId,
    p_user: user,
  })
  if (error) throw new Error('Could not atomically initialize the RecruitOS workspace owner: ' + error.message)
  if (!data || typeof data !== 'object' || typeof data.created !== 'boolean' || !Array.isArray(data.users)) {
    throw new Error('RecruitOS owner bootstrap returned an invalid result.')
  }
  return { created: data.created, reason: data.reason || null, users: data.users }
}


export async function recordCloudCandidatePipeline({ expectedWorkspace, workspace, auditEvents, submissions, pipelineEvents }) {
  if (!cloudPersistenceEnabled || !workspace || typeof workspace !== 'object'
    || !Array.isArray(auditEvents) || !Array.isArray(submissions)
    || !Array.isArray(pipelineEvents) || !pipelineEvents.length) {
    throw new Error('RecruitOS candidate pipeline transaction is unavailable or invalid.')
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
  }))
  const eventRows = pipelineEvents.map((row) => ({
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
  }))
  const { data, error } = await supabase.rpc('recruitos_record_candidate_pipeline', {
    p_tenant_id: tenantId,
    p_expected_workspace: expectedWorkspace,
    p_workspace: workspace,
    p_audit_events: auditEvents,
    p_submissions: submissionRows,
    p_pipeline_events: eventRows,
  })
  if (error) throw new Error('Could not atomically save RecruitOS candidate pipeline changes.')
  if (!data || typeof data.saved !== 'boolean') throw new Error('RecruitOS candidate pipeline RPC returned an invalid result.')
  return { saved: data.saved, reason: data.reason || null, duplicate: data.duplicate === true }
}

export async function recordCloudRecruitmentWorkflow({expectedWorkspace,workspace,auditEvents,submissions=[],pipelineEvents=[],interviews,interviewEvents}) {
  if(!cloudPersistenceEnabled||!workspace||typeof workspace!=='object'||!Array.isArray(auditEvents)||!Array.isArray(submissions)||!Array.isArray(pipelineEvents)) throw new Error('RecruitOS recruitment transaction is unavailable or invalid.')
  const submissionRows=submissions.map((row)=>({submission_id:row.submissionId,candidate_record_id:row.candidateRecordId,requirement_record_id:row.requirementRecordId,
    client_record_id:row.clientRecordId,recruiter_id:row.recruiterId,vendor_id:row.vendorId,source:row.source,stage:row.stage,notes:row.notes,submitted_at:row.submittedAt,
    created_at:row.createdAt,created_by:row.createdBy,created_by_name:row.createdByName,updated_at:row.updatedAt,updated_by:row.updatedBy,
    updated_by_name:row.updatedByName,version:row.version,server_created:row.serverCreated===true}));
  const pipelineEventRows=pipelineEvents.map((row)=>({event_id:row.id,submission_id:row.submissionId,candidate_record_id:row.candidateId,
    requirement_record_id:row.requirementId,client_record_id:row.clientId||null,from_stage:row.fromStage||null,to_stage:row.stage,action:row.action,
    actor_id:row.actorId,actor_name:row.actorName,notes:row.notes||'',occurred_at:row.at}));
  const {interviewRows,interviewEventRows}=toInterviewPersistenceRows({interviews,events:interviewEvents});
  const {data,error}=await supabase.rpc('recruitos_record_recruitment_workflow',{p_tenant_id:tenantId,p_expected_workspace:expectedWorkspace,p_workspace:workspace,
    p_audit_events:auditEvents,p_submissions:submissionRows,p_pipeline_events:pipelineEventRows,p_interviews:interviewRows,p_interview_events:interviewEventRows});
  if(error) throw new Error('Could not atomically save RecruitOS interview changes.');
  if(!data||typeof data.saved!=='boolean') throw new Error('RecruitOS recruitment RPC returned an invalid result.');
  return {saved:data.saved,reason:data.reason||null,duplicate:data.duplicate===true};
}

export async function recordCloudPlacementWorkflow({
  expectedWorkspace, workspace, auditEvents, submissions = [], pipelineEvents = [],
  interviews = [], interviewEvents = [], placementRows = [], offerDocumentRows = [],
  offerDocumentEvents = [], guaranteeRows = [], guaranteeEvents = [], deletedPlacementIds = [],
  incentiveRows = [], incentiveEvents = [],
}) {
  if (!cloudPersistenceEnabled || !workspace || typeof workspace !== 'object'
    || !Array.isArray(auditEvents) || !Array.isArray(submissions) || !Array.isArray(pipelineEvents)
    || !Array.isArray(interviews) || !Array.isArray(interviewEvents) || !Array.isArray(placementRows)
    || !Array.isArray(offerDocumentRows) || !Array.isArray(offerDocumentEvents)
    || !Array.isArray(guaranteeRows) || !Array.isArray(guaranteeEvents) || !Array.isArray(deletedPlacementIds)
    || !Array.isArray(incentiveRows) || !Array.isArray(incentiveEvents)
    || incentiveRows.length !== incentiveEvents.length) {
    throw new Error('RecruitOS placement transaction is unavailable or invalid.')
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
  }))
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
  }))
  if (interviews.length && !interviewEvents.length) throw new Error('RecruitOS interview event payload is incomplete.')
  const { interviewRows, interviewEventRows } = interviewEvents.length ? toInterviewPersistenceRows({ interviews, events: interviewEvents }) : { interviewRows: [], interviewEventRows: [] }
  const { data, error } = await supabase.rpc('recruitos_record_placement_workflow', {
    p_tenant_id: tenantId,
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
  })
  if (error) throw new Error('Could not atomically save RecruitOS offer and placement changes.')
  if (!data || typeof data.saved !== 'boolean') throw new Error('RecruitOS placement workflow RPC returned an invalid result.')
  return { saved: data.saved, reason: data.reason || null, duplicate: data.duplicate === true }
}

export async function writeCloudStore(filePath, payload) {
  const storeKey = storeKeyForFile(filePath)
  const { error } = await supabase
    .from('workspace_stores')
    .upsert({ tenant_id: tenantId, store_key: storeKey, payload, updated_at: new Date().toISOString() }, { onConflict: 'tenant_id,store_key' })
  if (error) throw new Error(`Could not save RecruitOS cloud store (${storeKey}): ${error.message}`)
}

function aiCreditLedgerEntryFromCloud(row) {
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
  }
}

export async function readCloudAiCreditLedger(limit = 10_000) {
  const { data, error } = await supabase
    .from('ai_credit_ledger')
    .select('*')
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: true })
    .limit(limit)
  if (error) throw new Error(`Could not read RecruitOS AI credit ledger: ${error.message}`)
  return (data || []).map(aiCreditLedgerEntryFromCloud)
}

export async function readCloudAiCreditLedgerForBackup(limit = 10_000) {
  if (!cloudPersistenceEnabled || !supabase) throw new Error('Reservation-safe AI credit backup requires cloud persistence.')
  if (!Number.isInteger(limit) || limit < 1 || limit > 10_000) throw new Error('RecruitOS AI credit backup limit is invalid.')
  const { data, error } = await supabase.rpc('recruitos_export_ai_credit_ledger_for_backup', {
    p_tenant_id: tenantId,
    p_limit: limit,
  })
  if (error) throw new Error(`Could not create reservation-safe RecruitOS AI credit backup: ${error.message}`)
  const snapshot = data
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)
    || !Number.isSafeInteger(snapshot.total) || snapshot.total < 0 || snapshot.total > limit
    || !Array.isArray(snapshot.entries) || snapshot.entries.length !== snapshot.total) {
    throw new Error('RecruitOS AI credit backup snapshot is incomplete or exceeds the configured limit.')
  }
  const seenIds = new Set()
  const seenKeys = new Set()
  return snapshot.entries.map((row) => {
    if (!row || typeof row !== 'object' || Array.isArray(row)
      || String(row.tenant_id || '') !== String(tenantId)
      || typeof row.id !== 'string' || !row.id
      || typeof row.idempotency_key !== 'string' || !row.idempotency_key.trim()
      || typeof row.entry_type !== 'string' || typeof row.bucket !== 'string'
      || !Number.isSafeInteger(row.credits_delta) || row.credits_delta === 0
      || typeof row.month !== 'string' || !/^\\d{4}-(0[1-9]|1[0-2])$/.test(row.month)
      || typeof row.created_at !== 'string') {
      throw new Error('RecruitOS AI credit backup contains an invalid or cross-tenant ledger row.')
    }
    if (seenIds.has(row.id) || seenKeys.has(row.idempotency_key)) {
      throw new Error('RecruitOS AI credit backup contains duplicate ledger identities.')
    }
    seenIds.add(row.id)
    seenKeys.add(row.idempotency_key)
    return aiCreditLedgerEntryFromCloud(row)
  })
}

export async function reserveCloudAiCredit(input) {
  if (!cloudPersistenceEnabled || !supabase) throw new Error('Durable RecruitOS AI credit reservations require cloud persistence.')
  const value = normalizeAiCreditReservationInput(input)
  const { data, error } = await supabase.rpc('recruitos_ai_credit_reserve', {
    p_tenant_id: tenantId,
    p_month: value.month,
    p_task: value.task,
    p_generation_id: value.generationId,
    p_included_credits: value.includedCredits,
    p_prior_usage_credits: value.priorUsageCredits,
    p_enforcement_enabled: value.enforcementEnabled,
    p_actor_id: value.actorId,
    p_ttl_seconds: value.ttlSeconds,
  })
  if (error) throw new Error('Could not atomically reserve RecruitOS AI credits: ' + error.message)
  return normalizeAiCreditReservationResult(data)
}

export async function settleCloudAiCreditReservation({ generationId, outcome }) {
  if (!cloudPersistenceEnabled || !supabase) throw new Error('Durable RecruitOS AI credit settlement requires cloud persistence.')
  const key = typeof generationId === 'string' ? generationId.trim() : ''
  if (!key || key.length > 128 || !['success', 'failure'].includes(outcome)) {
    throw new TypeError('RecruitOS AI credit settlement arguments are invalid.')
  }
  const { data, error } = await supabase.rpc('recruitos_ai_credit_settle_reservation', {
    p_tenant_id: tenantId,
    p_generation_id: key,
    p_outcome: outcome,
  })
  if (error) throw new Error('Could not atomically settle RecruitOS AI credits: ' + error.message)
  const result = normalizeAiCreditSettlementResult(data)
  return { ...result, entry: result.entry ? aiCreditLedgerEntryFromCloud(result.entry) : null }
}

export async function adjustCloudAiCreditLedger({ creditsDelta, reason, actorId, idempotencyKey }) {
  const { data, error } = await supabase.rpc('recruitos_ai_credit_adjust', {
    p_tenant_id: tenantId,
    p_credits_delta: creditsDelta,
    p_reason: reason,
    p_actor_id: actorId || null,
    p_idempotency_key: idempotencyKey,
  })
  if (error) throw new Error(`Could not atomically adjust RecruitOS AI credits: ${error.message}`)
  return { ...data, entry: data?.entry ? aiCreditLedgerEntryFromCloud(data.entry) : null }
}

export async function importCloudAiCreditLedger(entries) {
  if (!cloudPersistenceEnabled || !supabase) throw new Error('Reservation-safe AI credit restore requires cloud persistence.')
  if (!Array.isArray(entries) || entries.length > 10_000) throw new Error('AI credit ledger backup must contain at most 10000 entries.')
  const rows = entries.map((entry) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)
      || typeof entry.type !== 'string' || typeof entry.bucket !== 'string'
      || !Number.isSafeInteger(entry.creditsDelta) || entry.creditsDelta === 0
      || typeof entry.month !== 'string' || !/^\\d{4}-(0[1-9]|1[0-2])$/.test(entry.month)
      || typeof entry.idempotencyKey !== 'string' || !entry.idempotencyKey.trim()
      || entry.idempotencyKey.length > 128) {
      throw new Error('AI credit ledger backup contains an invalid entry.')
    }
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
    }
  })
  const { data, error } = await supabase.rpc('recruitos_import_ai_credit_ledger_for_restore', {
    p_tenant_id: tenantId,
    p_entries: rows,
  })
  if (error) throw new Error(`Could not atomically restore RecruitOS AI credit ledger: ${error.message}`)
  if (!data || typeof data !== 'object' || Array.isArray(data)
    || !Number.isInteger(data.imported) || data.imported < 0
    || !Number.isInteger(data.skipped) || data.skipped < 0
    || data.imported + data.skipped !== rows.length) {
    throw new Error('RecruitOS AI credit restore RPC returned an invalid result.')
  }
  return { imported: data.imported, skipped: data.skipped }
}
