const idOf = (value) => String(value ?? '').trim();

function requiredArray(value, label) {
  if (!Array.isArray(value)) throw new Error('RecruitOS ' + label + ' must be an array.');
  return value;
}

/** Converts validated candidate and pipeline projections into the single RPC payload. */
export function buildCandidateWorkflowPayload({
  tenantId, expectedWorkspace, workspace, auditEvents, candidateRows, candidateSkills,
  candidateEmployments, candidateEducation, candidateEvents, submissions, pipelineEvents, projectionOnly = false,
}) {
  if (!idOf(tenantId)) throw new Error('RecruitOS tenant ID is required for candidate persistence.');
  if ((expectedWorkspace != null && (typeof expectedWorkspace !== 'object' || Array.isArray(expectedWorkspace)))
    || !workspace || typeof workspace !== 'object' || Array.isArray(workspace)) {
    throw new Error('RecruitOS candidate workflow snapshots are invalid.');
  }
  const arrays = {
    auditEvents: requiredArray(auditEvents, 'audit events'),
    candidateRows: requiredArray(candidateRows, 'candidate rows'),
    candidateSkills: requiredArray(candidateSkills, 'candidate skills'),
    candidateEmployments: requiredArray(candidateEmployments, 'candidate employment rows'),
    candidateEducation: requiredArray(candidateEducation, 'candidate education rows'),
    candidateEvents: requiredArray(candidateEvents, 'candidate events'),
    submissions: requiredArray(submissions, 'submissions'),
    pipelineEvents: requiredArray(pipelineEvents, 'pipeline events'),
  };
  if (!projectionOnly && !arrays.candidateEvents.length && !arrays.pipelineEvents.length) {
    throw new Error('RecruitOS candidate workflow requires at least one profile or pipeline event.');
  }
  if (projectionOnly && (arrays.candidateEvents.length || arrays.pipelineEvents.length || arrays.auditEvents.length
    || expectedWorkspace == null || JSON.stringify(expectedWorkspace) !== JSON.stringify(workspace))) {
    throw new Error('RecruitOS projection-only candidate persistence requires an unchanged workspace snapshot and no audit events.');
  }
  const candidate = (row) => ({
    candidate_record_id: row.candidateRecordId,
    record_code: row.recordCode,
    full_name: row.fullName,
    role_title: row.roleTitle,
    email: row.email,
    email_normalized: row.emailNormalized,
    phone: row.phone,
    phone_normalized: row.phoneNormalized,
    location: row.location,
    experience_text: row.experienceText,
    source: row.source,
    status: row.status,
    recruiter_id: row.recruiterId,
    recruiter_name: row.recruiterName,
    vendor_id: row.vendorId,
    vendor_name: row.vendorName,
    consent_status: row.consentStatus,
    consent_date: row.consentDate,
    consent_withdrawn_at: row.consentWithdrawnAt,
    retention_until: row.retentionUntil,
    profile_snapshot: row.profileSnapshot,
    needs_review: row.needsReview === true,
    created_at: row.createdAt,
    created_by: row.createdBy,
    updated_at: row.updatedAt,
    updated_by: row.updatedBy,
  });
  const submission = (row) => ({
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
  });
  const pipelineEvent = (row) => ({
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
  });
  return {
    p_tenant_id: tenantId,
    p_expected_workspace: expectedWorkspace,
    p_workspace: workspace,
    p_audit_events: arrays.auditEvents,
    p_candidates: arrays.candidateRows.map(candidate),
    p_candidate_skills: arrays.candidateSkills.map((row) => ({
      candidate_record_id: row.candidateRecordId,
      skill_key: row.skillKey,
      skill_label: row.skillLabel,
      position: row.position,
    })),
    p_candidate_employments: arrays.candidateEmployments.map((row) => ({
      candidate_record_id: row.candidateRecordId,
      position: row.position,
      details: row.details,
    })),
    p_candidate_education: arrays.candidateEducation.map((row) => ({
      candidate_record_id: row.candidateRecordId,
      position: row.position,
      details: row.details,
    })),
    p_candidate_events: arrays.candidateEvents.map((row) => ({
      event_id: row.id,
      candidate_record_id: row.candidateId,
      action: row.action,
      changed_fields: row.changedFields,
      actor_id: row.actorId,
      actor_name: row.actorName,
      occurred_at: row.at,
    })),
    p_submissions: arrays.submissions.map(submission),
    p_pipeline_events: arrays.pipelineEvents.map(pipelineEvent),
    p_projection_only: projectionOnly === true,
  };
}
