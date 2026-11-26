import { toInterviewPersistenceRows } from '../server/interviewPersistence.js';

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
  if (!UUID_PATTERN.test(String(tenantId || '').trim())) throw new Error('RecruitOS tenant ID must be a valid UUID.');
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
      url.searchParams.set('select', 'payload');
      url.searchParams.set('tenant_id', `eq.${tenantId}`);
      url.searchParams.set('store_key', `eq.${storeKey}`);
      const response = await request(url.pathname + url.search, { method: 'GET' });
      let rows;
      try {
        rows = await response.json();
      } catch {
        throw new Error('RecruitOS cloud store returned an invalid response.');
      }
      if (!Array.isArray(rows) || rows.length > 1) throw new Error('RecruitOS cloud store returned an unexpected result.');
      return rows[0]?.payload ?? null;
    },


    async bootstrapOwner(user) {
      if (!user || typeof user !== 'object' || Array.isArray(user)) throw new Error('RecruitOS owner account is invalid.');
      const response = await request('/rest/v1/rpc/recruitos_bootstrap_workspace_owner', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_tenant_id: tenantId, p_user: user }),
      });
      let result;
      try { result = await response.json(); } catch { throw new Error('RecruitOS owner bootstrap returned an invalid response.'); }
      if (!result || typeof result !== 'object' || typeof result.created !== 'boolean' || !Array.isArray(result.users)) {
        throw new Error('RecruitOS owner bootstrap returned an unexpected result.');
      }
      return { created: result.created, reason: result.reason || null, users: result.users };
    },


    async replaceUsers(expectedUsers, users) {
      if (!Array.isArray(expectedUsers) || !Array.isArray(users)) throw new Error('RecruitOS user collections must be arrays.');
      const response = await request('/rest/v1/rpc/recruitos_replace_workspace_users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_tenant_id: tenantId, p_expected_users: expectedUsers, p_users: users }),
      });
      let result;
      try { result = await response.json(); } catch { throw new Error('RecruitOS user update returned an invalid response.'); }
      if (!result || typeof result.saved !== 'boolean') throw new Error('RecruitOS user update returned an unexpected result.');
      return { saved: result.saved, reason: result.reason || null };
    },


    async recordCandidatePipeline({ expectedWorkspace, workspace, auditEvents, submissions, pipelineEvents }) {
      if (!workspace || typeof workspace !== 'object' || !Array.isArray(auditEvents)
        || !Array.isArray(submissions) || !Array.isArray(pipelineEvents) || !pipelineEvents.length) {
        throw new Error('RecruitOS candidate pipeline transaction is invalid.');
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
      }));
      const response = await request('/rest/v1/rpc/recruitos_record_candidate_pipeline', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          p_tenant_id: tenantId,
          p_expected_workspace: expectedWorkspace,
          p_workspace: workspace,
          p_audit_events: auditEvents,
          p_submissions: submissionRows,
          p_pipeline_events: eventRows,
        }),
      });
      let result;
      try { result = await response.json(); } catch { throw new Error('RecruitOS candidate pipeline RPC returned an invalid response.'); }
      if (!result || typeof result.saved !== 'boolean') throw new Error('RecruitOS candidate pipeline RPC returned an unexpected result.');
      return { saved: result.saved, reason: result.reason || null, duplicate: result.duplicate === true };
    },

    async recordRecruitmentWorkflow({expectedWorkspace,workspace,auditEvents,submissions=[],pipelineEvents=[],interviews,interviewEvents}) {
      if(!workspace||typeof workspace!=='object'||!Array.isArray(auditEvents)||!Array.isArray(submissions)||!Array.isArray(pipelineEvents)) throw new Error('RecruitOS recruitment transaction is invalid.');
      const submissionRows=submissions.map((row)=>({submission_id:row.submissionId,candidate_record_id:row.candidateRecordId,requirement_record_id:row.requirementRecordId,
        client_record_id:row.clientRecordId,recruiter_id:row.recruiterId,vendor_id:row.vendorId,source:row.source,stage:row.stage,notes:row.notes,
        submitted_at:row.submittedAt,created_at:row.createdAt,created_by:row.createdBy,created_by_name:row.createdByName,updated_at:row.updatedAt,
        updated_by:row.updatedBy,updated_by_name:row.updatedByName,version:row.version,server_created:row.serverCreated===true}));
      const pipelineEventRows=pipelineEvents.map((row)=>({event_id:row.id,submission_id:row.submissionId,candidate_record_id:row.candidateId,
        requirement_record_id:row.requirementId,client_record_id:row.clientId||null,from_stage:row.fromStage||null,to_stage:row.stage,action:row.action,
        actor_id:row.actorId,actor_name:row.actorName,notes:row.notes||'',occurred_at:row.at}));
      const {interviewRows,interviewEventRows}=toInterviewPersistenceRows({interviews,events:interviewEvents});
      const response=await request('/rest/v1/rpc/recruitos_record_recruitment_workflow',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({p_tenant_id:tenantId,p_expected_workspace:expectedWorkspace,p_workspace:workspace,p_audit_events:auditEvents,
          p_submissions:submissionRows,p_pipeline_events:pipelineEventRows,p_interviews:interviewRows,p_interview_events:interviewEventRows})});
      let result;try{result=await response.json();}catch{throw new Error('RecruitOS recruitment RPC returned an invalid response.');}
      if(!result||typeof result.saved!=='boolean')throw new Error('RecruitOS recruitment RPC returned an unexpected result.');
      return {saved:result.saved,reason:result.reason||null,duplicate:result.duplicate===true};
    },

    async recordPlacementWorkflow({
      expectedWorkspace, workspace, auditEvents, submissions = [], pipelineEvents = [],
      interviews = [], interviewEvents = [], placementRows = [], offerDocumentRows = [],
      offerDocumentEvents = [], guaranteeRows = [], guaranteeEvents = [], deletedPlacementIds = [],
      incentiveRows = [], incentiveEvents = [], vendorPayoutRows = [], vendorPayoutEvents = [], vendorPayoutPayments = [],
    }) {
      const arrays = [auditEvents, submissions, pipelineEvents, interviews, interviewEvents, placementRows,
        offerDocumentRows, offerDocumentEvents, guaranteeRows, guaranteeEvents, deletedPlacementIds, incentiveRows, incentiveEvents,
        vendorPayoutRows, vendorPayoutEvents, vendorPayoutPayments];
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
      if (vendorPayoutRows.length === 0 && (vendorPayoutEvents.length || vendorPayoutPayments.length)) throw new Error('RecruitOS vendor payout event payload is incomplete.');
      if (vendorPayoutRows.length && vendorPayoutEvents.length < vendorPayoutRows.length) throw new Error('RecruitOS vendor payout event payload is incomplete.');
      const { interviewRows, interviewEventRows } = interviewEvents.length ? toInterviewPersistenceRows({ interviews, events: interviewEvents }) : { interviewRows: [], interviewEventRows: [] };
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
      }));
      const vendorPayoutEventJsonRows = vendorPayoutEvents.map((row) => ({
        event_id: row.eventId, payout_id: row.payoutId, vendor_record_id: row.vendorId, action: row.action,
        from_status: row.fromStatus, to_status: row.toStatus, actor_id: row.actorId, actor_name: row.actorName,
        occurred_at: row.occurredAt, note: row.note, payment_id: row.paymentId,
      }));
      const vendorPayoutPaymentJsonRows = vendorPayoutPayments.map((row) => ({
        payment_id: row.paymentId, payout_id: row.payoutId, vendor_record_id: row.vendorId,
        amount_minor: row.amountMinor, paid_date: row.paidDate, currency: row.currency, method: row.method,
        transaction_reference: row.transactionReference, note: row.note, actor_id: row.actorId,
        actor_name: row.actorName, recorded_at: row.recordedAt,
      }));
      const response = await request('/rest/v1/rpc/recruitos_record_placement_workflow', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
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
        }),
      });
      let result;
      try { result = await response.json(); } catch { throw new Error('RecruitOS placement workflow RPC returned an invalid response.'); }
      if (!result || typeof result.saved !== 'boolean') throw new Error('RecruitOS placement workflow RPC returned an unexpected result.');
      return { saved: result.saved, reason: result.reason || null, duplicate: result.duplicate === true };
    },

    async writeStore(storeKey, payload) {
      validateStoreKey(storeKey);
      const url = new URL('/rest/v1/workspace_stores', projectUrl);
      url.searchParams.set('on_conflict', 'tenant_id,store_key');
      const body = JSON.stringify([{
        tenant_id: tenantId,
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
