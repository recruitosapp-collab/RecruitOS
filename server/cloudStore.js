import { normalizeInterviewRegistryPage } from './interviewRegistryQuery.js';
import { normalizePlacementRegistryPage } from './placementRegistryQuery.js';
import { normalizeFinanceRegistryPage } from './financeRegistryQuery.js'
import { normalizeAgreementRegistryExport, normalizeAgreementRegistryPage } from './agreementRegistryQuery.js';
import { createClient } from '@supabase/supabase-js'
import { toInterviewPersistenceRows } from './interviewPersistence.js'
import { normalizeRequirementRegistryPage } from './requirementRegistryQuery.js'
import { buildCandidateWorkflowPayload } from './candidateRegistryPersistence.js'
import { normalizeCandidateRegistryPage } from './candidateRegistryQuery.js'
import { normalizeSubmissionRegistryPage } from './submissionRegistryQuery.js'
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


export async function recordCloudCandidatePipeline({
  expectedWorkspace, workspace, auditEvents, submissions, pipelineEvents,
  candidateRows = [], candidateSkills = [], candidateEmployments = [],
  candidateEducation = [], candidateEvents = [],
}) {
  if (!cloudPersistenceEnabled) throw new Error('RecruitOS candidate workflow transaction is unavailable.')
  const payload = buildCandidateWorkflowPayload({
    tenantId, expectedWorkspace, workspace, auditEvents, submissions, pipelineEvents,
    candidateRows, candidateSkills, candidateEmployments, candidateEducation, candidateEvents,
  })
  const { data, error } = await supabase.rpc('recruitos_record_candidate_workflow', payload)
  if (error) throw new Error('Could not atomically save RecruitOS candidate profile and pipeline changes.')
  if (!data || typeof data.saved !== 'boolean') throw new Error('RecruitOS candidate workflow RPC returned an invalid result.')
  return { saved: data.saved, reason: data.reason || null, duplicate: data.duplicate === true }
}


export async function recordCloudCandidateConsentAndAudit({
  expectedWorkspace, workspace, auditEvents, consentEvent,
  candidateRows = [], candidateSkills = [], candidateEmployments = [],
  candidateEducation = [], candidateEvents = [], submissions = [], pipelineEvents = [],
  interviews = [], interviewEvents = [], interviewAuditEvents = [],
}) {
  if (!cloudPersistenceEnabled) throw new Error('RecruitOS candidate consent transaction is unavailable.');
  if (!expectedWorkspace || typeof expectedWorkspace !== 'object' || Array.isArray(expectedWorkspace)
    || !workspace || typeof workspace !== 'object' || Array.isArray(workspace)
    || !Array.isArray(auditEvents) || !Array.isArray(candidateRows) || !Array.isArray(candidateEvents)
    || !Array.isArray(submissions) || !Array.isArray(pipelineEvents)
    || !Array.isArray(interviews) || !Array.isArray(interviewEvents) || !Array.isArray(interviewAuditEvents)
    || !consentEvent || typeof consentEvent !== 'object' || Array.isArray(consentEvent)) {
    throw new Error('RecruitOS candidate consent transaction payload is invalid.');
  }
  const candidatePayload = buildCandidateWorkflowPayload({
    tenantId, expectedWorkspace, workspace, auditEvents, submissions, pipelineEvents,
    candidateRows, candidateSkills, candidateEmployments, candidateEducation, candidateEvents,
  });
  let interviewRows = [];
  let interviewEventRows = [];
  if (interviews.length || interviewEvents.length) {
    if (!interviews.length || !interviewEvents.length) throw new Error('RecruitOS interview persistence requires changed interviews and append-only events together.');
    ({ interviewRows, interviewEventRows } = toInterviewPersistenceRows({ interviews, events: interviewEvents }));
  }
  const recruitment = {
    candidates: candidatePayload.p_candidates,
    candidate_skills: candidatePayload.p_candidate_skills,
    candidate_employments: candidatePayload.p_candidate_employments,
    candidate_education: candidatePayload.p_candidate_education,
    candidate_events: candidatePayload.p_candidate_events,
    submissions: candidatePayload.p_submissions,
    pipeline_events: candidatePayload.p_pipeline_events,
    interviews: interviewRows,
    interview_events: interviewEventRows,
    interview_audit_events: interviewAuditEvents,
  };
  const { data, error } = await supabase.rpc('recruitos_record_candidate_consent', {
    p_tenant_id: tenantId,
    p_expected_workspace: expectedWorkspace,
    p_workspace: workspace,
    p_audit_events: auditEvents,
    p_consent_event: consentEvent,
    p_recruitment: recruitment,
  });
  if (error?.code === '40001' || error?.code === '23505') return { saved: false, reason: 'conflict', duplicate: false };
  if (error) throw new Error('Could not atomically save candidate consent, profile, pipeline and interview changes.');
  if (!data || typeof data.saved !== 'boolean') throw new Error('RecruitOS candidate consent RPC returned an invalid result.');
  return { saved: data.saved, reason: data.reason || null, duplicate: data.duplicate === true };
}

export async function readCloudCandidateRegistry(query) {
  if (!cloudPersistenceEnabled) throw new Error('RecruitOS candidate registry read is unavailable without cloud persistence.')
  if (!query || typeof query !== 'object'
    || !Number.isInteger(query.page) || query.page < 1
    || !Number.isInteger(query.pageSize) || query.pageSize < 1 || query.pageSize > 50
    || !Number.isInteger(query.offset) || query.offset < 0 || query.offset > 500000
    || String(query.query || '').length > 120
    || ['clientId', 'invoiceId', 'agreementId', 'candidateId', 'ownerId', 'owner'].some((key) => String(query[key] || '').length > 128)) {
    throw new Error('RecruitOS candidate registry query is invalid.')
  }
  const { data, error } = await supabase.rpc('recruitos_list_candidate_registry', {
    p_tenant_id: tenantId,
    p_query: String(query.query || ''),
    p_status: query.status || null,
    p_recruiter_id: query.recruiterId || null,
    p_vendor_id: query.vendorId || null,
    p_limit: query.pageSize,
    p_offset: query.offset,
  })
  if (error) throw new Error('Could not load the RecruitOS candidate registry.')
  return normalizeCandidateRegistryPage(data, query)
}


export async function readCloudSubmissionRegistry(query) {
  if(!cloudPersistenceEnabled)throw new Error('RecruitOS submission registry read is unavailable without cloud persistence.');
  const configuredTenantId=process.env.RECRUITOS_TENANT_ID?.trim();
  if(!configuredTenantId||configuredTenantId.toLowerCase()!==tenantId.toLowerCase())throw new Error('RecruitOS submission registry read requires an explicit tenant binding.');
  if(!query||typeof query!=='object'||!Number.isInteger(query.page)||query.page<1||!Number.isInteger(query.pageSize)||query.pageSize<1||query.pageSize>50
    ||!Number.isInteger(query.offset)||query.offset<0||query.offset>500000||String(query.query||'').length>120
    ||['candidateId','requirementId','clientId','recruiterId','vendorId'].some(k=>String(query[k]||'').length>128)||String(query.source||'').length>80)throw new Error('RecruitOS submission registry query is invalid.');
  const{data,error}=await supabase.rpc('recruitos_list_submission_registry',{p_tenant_id:tenantId,p_query:String(query.query||''),p_stage:query.stage||null,p_source:query.source||null,
    p_candidate_id:query.candidateId||null,p_requirement_id:query.requirementId||null,p_client_id:query.clientId||null,p_recruiter_id:query.recruiterId||null,
    p_vendor_id:query.vendorId||null,p_date_from:query.dateFrom||null,p_date_to:query.dateTo||null,p_limit:query.pageSize,p_offset:query.offset});
  if(error)throw new Error('Could not load the RecruitOS submission registry.');
  return normalizeSubmissionRegistryPage(data,query);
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
  incentiveRows = [], incentiveEvents = [], vendorPayoutRows = [], vendorPayoutEvents = [], vendorPayoutPayments = [],
}) {
  if (!cloudPersistenceEnabled || !workspace || typeof workspace !== 'object'
    || !Array.isArray(auditEvents) || !Array.isArray(submissions) || !Array.isArray(pipelineEvents)
    || !Array.isArray(interviews) || !Array.isArray(interviewEvents) || !Array.isArray(placementRows)
    || !Array.isArray(offerDocumentRows) || !Array.isArray(offerDocumentEvents)
    || !Array.isArray(guaranteeRows) || !Array.isArray(guaranteeEvents) || !Array.isArray(deletedPlacementIds)
    || !Array.isArray(incentiveRows) || !Array.isArray(incentiveEvents)
    || !Array.isArray(vendorPayoutRows) || !Array.isArray(vendorPayoutEvents) || !Array.isArray(vendorPayoutPayments)
    || incentiveRows.length !== incentiveEvents.length
    || (vendorPayoutRows.length === 0 && (vendorPayoutEvents.length > 0 || vendorPayoutPayments.length > 0))) {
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
  const vendorPayoutJsonRows = vendorPayoutRows.map((row) => ({
    payout_id: row.payoutId, payout_number: row.payoutNumber, vendor_record_id: row.vendorId,
    placement_id: row.placementId, candidate_record_id: row.candidateId, amount_minor: row.amountMinor,
    commission_rate: row.commissionRate, legacy_imported: row.legacyImported,
    currency: row.currency, due_date: row.dueDate, vendor_invoice_document_id: row.vendorInvoiceId,
    vendor_invoice_reference: row.vendorInvoiceReference, note: row.note, status: row.status,
    paid_amount_minor: row.paidAmountMinor, paid_at: row.paidAt, created_at: row.createdAt,
    created_by: row.createdBy, created_by_name: row.createdByName, updated_at: row.updatedAt,
    updated_by: row.updatedBy, updated_by_name: row.updatedByName, version: row.version,
    legacy_paid: row.legacyPaid, snapshot: row.snapshot,
  }))
  const vendorPayoutEventJsonRows = vendorPayoutEvents.map((row) => ({
    event_id: row.eventId, payout_id: row.payoutId, vendor_record_id: row.vendorId, action: row.action,
    from_status: row.fromStatus, to_status: row.toStatus, actor_id: row.actorId, actor_name: row.actorName,
    occurred_at: row.occurredAt, note: row.note, payment_id: row.paymentId,
  }))
  const vendorPayoutPaymentJsonRows = vendorPayoutPayments.map((row) => ({
    payment_id: row.paymentId, payout_id: row.payoutId, vendor_record_id: row.vendorId,
    amount_minor: row.amountMinor, paid_date: row.paidDate, currency: row.currency, method: row.method,
    transaction_reference: row.transactionReference, note: row.note, actor_id: row.actorId,
    actor_name: row.actorName, recorded_at: row.recordedAt,
  }))
  if (vendorPayoutRows.length && vendorPayoutEventJsonRows.length < vendorPayoutRows.length) {
    throw new Error('RecruitOS vendor payout event payload is incomplete.')
  }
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
    p_vendor_payouts: vendorPayoutJsonRows,
    p_vendor_payout_events: vendorPayoutEventJsonRows,
    p_vendor_payout_payments: vendorPayoutPaymentJsonRows,
  })
  if (error) throw new Error('Could not atomically save RecruitOS offer and placement changes.')
  if (!data || typeof data.saved !== 'boolean') throw new Error('RecruitOS placement workflow RPC returned an invalid result.')
  return { saved: data.saved, reason: data.reason || null, duplicate: data.duplicate === true }
}

export async function readCloudRequirementRegistry(query) {
  if (!cloudPersistenceEnabled) throw new Error('RecruitOS requirement registry read is unavailable without cloud persistence.')
  if (!query || typeof query !== 'object'
    || !Number.isInteger(query.page) || query.page < 1
    || !Number.isInteger(query.pageSize) || query.pageSize < 1 || query.pageSize > 50
    || !Number.isInteger(query.offset) || query.offset < 0 || query.offset > 500000
    || String(query.query || '').length > 120) {
    throw new Error('RecruitOS requirement registry query is invalid.')
  }
  const { data, error } = await supabase.rpc('recruitos_list_requirement_registry', {
    p_tenant_id: tenantId,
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
  })
  if (error) throw new Error('Could not load the RecruitOS requirement registry.')
  return normalizeRequirementRegistryPage(data, query)
}

export async function readCloudInterviewRegistry(query) {
  if (!cloudPersistenceEnabled) throw new Error('RecruitOS interview registry read is unavailable without cloud persistence.')
  if (!query || typeof query !== 'object'
    || !Number.isInteger(query.page) || query.page < 1
    || !Number.isInteger(query.pageSize) || query.pageSize < 1 || query.pageSize > 50
    || !Number.isInteger(query.offset) || query.offset < 0 || query.offset > 500000
    || String(query.query || '').length > 120) {
    throw new Error('RecruitOS interview registry query is invalid.')
  }
  const { data, error } = await supabase.rpc('recruitos_list_interview_registry', {
    p_tenant_id: tenantId,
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
  })
  if (error) throw new Error('Could not load the RecruitOS interview registry.')
  return normalizeInterviewRegistryPage(data, query)
}

export async function readCloudPlacementRegistry(query) {
  if (!cloudPersistenceEnabled) throw new Error('RecruitOS placement registry read is unavailable without cloud persistence.')
  const configuredTenantId = process.env.RECRUITOS_TENANT_ID?.trim()
  if (!configuredTenantId || configuredTenantId !== tenantId) throw new Error('RecruitOS placement registry read requires an explicit tenant binding.')
  if (!query || typeof query !== 'object'
    || !Number.isInteger(query.page) || query.page < 1
    || !Number.isInteger(query.pageSize) || query.pageSize < 1 || query.pageSize > 50
    || !Number.isInteger(query.offset) || query.offset < 0 || query.offset > 500000
    || String(query.query || '').length > 120) {
    throw new Error('RecruitOS placement registry query is invalid.')
  }
  const { data, error } = await supabase.rpc('recruitos_list_placement_registry', {
    p_tenant_id: tenantId,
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
  })
  if (error) throw new Error('Could not load the RecruitOS placement registry.')
  return normalizePlacementRegistryPage(data, query)
}

export async function readCloudAgreementRegistry(query) {
  if (!cloudPersistenceEnabled) throw new Error('RecruitOS agreement registry read is unavailable without cloud persistence.');
  const configuredTenantId = process.env.RECRUITOS_TENANT_ID?.trim();
  if (!configuredTenantId || configuredTenantId !== tenantId) throw new Error('RecruitOS agreement registry read requires an explicit tenant binding.');
  if (!query || typeof query !== 'object'
    || !Number.isInteger(query.page) || query.page < 1
    || !Number.isInteger(query.pageSize) || query.pageSize < 1 || query.pageSize > 50
    || !Number.isInteger(query.offset) || query.offset < 0 || query.offset > 500000
    || String(query.query || '').length > 120
    || String(query.clientId || '').length > 128) {
    throw new Error('RecruitOS agreement registry query is invalid.');
  }
  const { data, error } = await supabase.rpc('recruitos_list_agreement_registry', {
    p_tenant_id: tenantId,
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
  });
  if (error) throw new Error('Could not load the RecruitOS agreement registry.');
  return normalizeAgreementRegistryPage(data, query);
}

export async function readCloudAgreementRegistryExport(query) {
  if (!cloudPersistenceEnabled) throw new Error('RecruitOS agreement export is unavailable without cloud persistence.');
  const configuredTenantId = process.env.RECRUITOS_TENANT_ID?.trim();
  if (!configuredTenantId || configuredTenantId !== tenantId) throw new Error('RecruitOS agreement export requires an explicit tenant binding.');
  const maxRows = Number(query?.maxRows);
  if (!Number.isInteger(maxRows) || maxRows < 1 || maxRows > 5000 || String(query?.query || '').length > 120 || String(query?.clientId || '').length > 128) throw new Error('RecruitOS agreement export query is invalid.');
  const { data, error } = await supabase.rpc('recruitos_export_agreement_registry', {
    p_tenant_id: tenantId, p_query: String(query.query || ''), p_status: query.status || null,
    p_type: query.type || null, p_client_id: query.clientId || null,
    p_effective_from: query.effectiveFrom || null, p_effective_to: query.effectiveTo || null,
    p_expiry_from: query.expiryFrom || null, p_expiry_to: query.expiryTo || null, p_max_rows: maxRows,
  });
  if (error) throw new Error('Could not export the RecruitOS agreement registry.');
  return normalizeAgreementRegistryExport(data, maxRows);
}

export async function readCloudFinanceRegistry(query) {
  if (!cloudPersistenceEnabled) throw new Error('RecruitOS finance registry read is unavailable without cloud persistence.');
  const configuredTenantId = process.env.RECRUITOS_TENANT_ID?.trim();
  if (!configuredTenantId || configuredTenantId !== tenantId) throw new Error('RecruitOS finance registry read requires an explicit tenant binding.');
  if (!query || typeof query !== 'object'
    || !['invoices', 'collections'].includes(query.view)
    || !Number.isInteger(query.page) || query.page < 1
    || !Number.isInteger(query.pageSize) || query.pageSize < 1 || query.pageSize > 50
    || !Number.isInteger(query.offset) || query.offset < 0 || query.offset > 500000
    || String(query.query || '').length > 120) {
    throw new Error('RecruitOS finance registry query is invalid.');
  }
  const { data, error } = await supabase.rpc('recruitos_list_finance_workspace_registry', {
    p_tenant_id: tenantId,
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
  });
  if (error) throw new Error('Could not load the RecruitOS finance registry.');
  return normalizeFinanceRegistryPage(data, query);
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

export async function recordCloudAiCreditUsage({ month, task, generationId, includedCredits, priorUsageCredits, enforcementEnabled }) {
  const { data, error } = await supabase.rpc('recruitos_ai_credit_record_usage', {
    p_tenant_id: tenantId,
    p_month: month,
    p_task: task,
    p_generation_id: generationId,
    p_included_credits: includedCredits,
    p_prior_usage_credits: priorUsageCredits,
    p_enforcement_enabled: enforcementEnabled === true,
  })
  if (error) throw new Error(`Could not atomically record RecruitOS AI credit usage: ${error.message}`)
  return { ...data, entry: data?.entry ? aiCreditLedgerEntryFromCloud(data.entry) : null }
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
  if (!Array.isArray(entries)) throw new Error('AI credit ledger backup must be an array.')
  const rows = entries.map((entry) => ({
    tenant_id: tenantId,
    entry_type: entry.type,
    bucket: entry.bucket,
    credits_delta: entry.creditsDelta,
    month: entry.month,
    task: entry.task || null,
    idempotency_key: entry.idempotencyKey,
    reference_id: entry.referenceId || null,
    reason: entry.reason || null,
    actor_id: entry.actorId || null,
    created_at: entry.createdAt || new Date().toISOString(),
    expires_at: entry.expiresAt || null,
  }))
  for (let offset = 0; offset < rows.length; offset += 500) {
    const { error } = await supabase.from('ai_credit_ledger').upsert(rows.slice(offset, offset + 500), {
      onConflict: 'tenant_id,idempotency_key',
      ignoreDuplicates: true,
    })
    if (error) throw new Error(`Could not merge backed-up RecruitOS AI credits: ${error.message}`)
  }
  return { imported: rows.length }
}
