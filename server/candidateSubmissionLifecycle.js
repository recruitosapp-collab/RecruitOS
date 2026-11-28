import { hasCurrentCandidateConsentEvidence } from '../src/candidateConsent.js';
const STAGES = new Set(['Submitted', 'Screening', 'Shortlisted', 'Interview', 'Selected', 'Offer', 'Offered', 'Placed', 'Rejected', 'Withdrawn', 'Joined']);
const ACTIVE_STAGES = new Set(['Submitted', 'Screening', 'Shortlisted', 'Interview', 'Selected', 'Offer', 'Offered']);
const TERMINAL_STAGES = new Set(['Placed', 'Rejected', 'Withdrawn', 'Joined']);
const OPEN_REQUIREMENT_STATUSES = new Set(['active', 'open', 'in progress', 'candidates submitted', 'interview', 'offer']);
const TRANSITIONS = {
  Submitted: new Set(['Screening', 'Shortlisted', 'Rejected', 'Withdrawn']),
  Screening: new Set(['Shortlisted', 'Rejected', 'Withdrawn']),
  Shortlisted: new Set(['Interview', 'Rejected', 'Withdrawn']),
  Interview: new Set(['Selected', 'Offer', 'Rejected', 'Withdrawn']),
  Selected: new Set(['Offer', 'Offered', 'Rejected', 'Withdrawn']),
  Offer: new Set(['Placed', 'Joined', 'Rejected', 'Withdrawn']),
  Offered: new Set(['Placed', 'Joined', 'Rejected', 'Withdrawn']),
  Placed: new Set(), Rejected: new Set(), Withdrawn: new Set(), Joined: new Set(),
};
const fail = (error, status = 400) => ({ ok: false, error, status });
const idOf = (value) => String(value ?? '').trim();
const normalize = (value) => String(value ?? '').trim().toLowerCase();
const safeNote = (value) => String(value ?? '').trim();
const hasOwn = (value, key) => Object.prototype.hasOwnProperty.call(value || {}, key);

function validDateOnly(value) {
  const date = String(value || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(date + 'T00:00:00.000Z');
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}
function uniqueById(rows, id) {
  if (!Array.isArray(rows) || !id) return [];
  return rows.filter((row) => idOf(row?.id) === idOf(id));
}
function requirementIsOpen(requirement) {
  return OPEN_REQUIREMENT_STATUSES.has(normalize(requirement?.status));
}
function normalizeClientLink(requirement, clients) {
  const clientId = idOf(requirement?.clientId);
  if (clientId) {
    const matches = uniqueById(clients, clientId);
    if (matches.length !== 1) return { error: 'The requirement client must resolve uniquely inside this workspace.' };
    return { clientId, client: String(matches[0].company || matches[0].name || requirement.client || '').trim() };
  }
  const clientName = String(requirement?.client || '').trim();
  if (!clientName) return { clientId: '', client: '' };
  const matches = (Array.isArray(clients) ? clients : []).filter((row) => normalize(row.company || row.name) === normalize(clientName));
  if (matches.length > 1) return { error: 'The requirement client name is ambiguous; link the requirement to a client record.' };
  return matches.length === 1
    ? { clientId: idOf(matches[0].id), client: String(matches[0].company || matches[0].name || clientName).trim() }
    : { clientId: '', client: clientName };
}
function joinedPlacementExists(workspace, candidateId, requirementId) {
  const placements = workspace?.workspaceData?.Placements;
  return Array.isArray(placements) && placements.some((placement) =>
    idOf(placement?.candidateId) === candidateId
    && idOf(placement?.requirementId) === requirementId
    && normalize(placement?.status) === 'joined');
}
function normalizedSubmission(record, candidateId) {
  return {
    submissionId: idOf(record.id),
    candidateRecordId: candidateId,
    requirementRecordId: idOf(record.requirementId),
    clientRecordId: idOf(record.clientId) || null,
    recruiterId: idOf(record.recruiterId) || null,
    vendorId: idOf(record.vendorId) || null,
    source: String(record.source || 'Direct').trim().slice(0, 80),
    stage: String(record.stage),
    notes: safeNote(record.notes),
    submittedAt: record.submittedAt || null,
    createdAt: record.createdAt || null,
    createdBy: idOf(record.createdBy) || null,
    createdByName: String(record.createdByName || '').slice(0, 120) || null,
    updatedAt: record.updatedAt || null,
    updatedBy: idOf(record.updatedBy) || null,
    updatedByName: String(record.updatedByName || '').slice(0, 120) || null,
    version: Number.isInteger(record.version) && record.version > 0 ? record.version : 1,
    serverCreated: record.serverCreated === true,
  };
}
function pipelineEvent(event, candidateId, requirementId, clientId, submissionId) {
  return {
    id: event.id, submissionId, candidateId, requirementId, clientId: clientId || '',
    fromStage: event.fromStage || '', stage: event.stage, action: event.action,
    actorId: event.actorId, actorName: event.actorName, notes: event.notes || '', at: event.at,
  };
}

/** Validates candidate submissions and stamps append-only pipeline events on the server. */
export function applyCandidateSubmissionLifecycle(nextWorkspace, previousWorkspace, actor, options = {}) {
  if (!nextWorkspace || typeof nextWorkspace !== 'object' || Array.isArray(nextWorkspace)
    || !Array.isArray(nextWorkspace.candidates) || !Array.isArray(nextWorkspace.requirements)) {
    return fail('Candidate submission workspace data is invalid.');
  }
  const actorId = idOf(actor?.id);
  const actorName = String(actor?.name || actor?.email || 'Workspace user').trim().slice(0, 120);
  if (!actorId || !actorName) return fail('A signed-in workspace actor is required to change candidate submissions.', 403);
  const instant = new Date(options.at || Date.now());
  if (!Number.isFinite(instant.getTime())) return fail('Candidate submission timestamp is invalid.');
  const at = instant.toISOString();
  const today = validDateOnly(options.today) ? options.today : at.slice(0, 10);
  const idFactory = typeof options.idFactory === 'function' ? options.idFactory : () => globalThis.crypto.randomUUID();
  const previousCandidates = Array.isArray(previousWorkspace?.candidates) ? previousWorkspace.candidates : [];
  const previousByCandidate = new Map(previousCandidates.filter((row) => row?.id != null).map((row) => [idOf(row.id), row]));
  const requirements = nextWorkspace.requirements;
  const clients = Array.isArray(nextWorkspace.clients) ? nextWorkspace.clients : [];
  const recruiters = Array.isArray(nextWorkspace.workspaceData?.Recruiters) ? nextWorkspace.workspaceData.Recruiters : [];
  const vendors = Array.isArray(nextWorkspace.workspaceData?.Vendors) ? nextWorkspace.workspaceData.Vendors : [];
  const previousSubmissions = previousCandidates.flatMap((candidate) =>
    (Array.isArray(candidate?.submissions) ? candidate.submissions : []).map((submission) => ({ candidateId: idOf(candidate.id), submission })));
  const candidateIds = new Set();
  const submissionIds = new Set();
  const seenPairs = new Set();
  const events = [];
  const changedSubmissions = [];
  const changedRequirementIds = new Set();
  const outputCandidates = [];

  for (const candidate of nextWorkspace.candidates) {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return fail('Candidate records must be valid objects.');
    const candidateId = idOf(candidate.id);
    if (!candidateId || candidateIds.has(candidateId)) return fail('Candidate IDs must be present and unique before creating submissions.');
    candidateIds.add(candidateId);
    const previousCandidate = previousByCandidate.get(candidateId);
    const previousRows = Array.isArray(previousCandidate?.submissions) ? previousCandidate.submissions : [];
    const previousBySubmission = new Map(previousRows.filter((row) => row?.id != null).map((row) => [idOf(row.id), row]));
    const incomingRows = Array.isArray(candidate.submissions) ? candidate.submissions : previousRows;
    if (!Array.isArray(incomingRows)) return fail('Candidate submissions must be an array.');
    const outputRows = [];
    const seenForCandidate = new Set();

    for (const source of incomingRows) {
      if (!source || typeof source !== 'object' || Array.isArray(source)) return fail('Submission records must be valid objects.');
      const previous = previousBySubmission.get(idOf(source.id));
      const submissionId = previous ? idOf(previous.id) : ('SUB-' + idOf(idFactory()));
      if (!submissionId || submissionId.length > 128 || seenForCandidate.has(submissionId) || submissionIds.has(submissionId)) {
        return fail('Submission IDs must be present, bounded and unique across the workspace.');
      }
      seenForCandidate.add(submissionId);
      submissionIds.add(submissionId);
      const requirementId = idOf(previous?.requirementId || source.requirementId);
      if (!requirementId || (previous && idOf(source.requirementId || previous.requirementId) !== requirementId)) {
        return fail('A submission cannot be moved to another requirement.');
      }
      const requirementMatches = uniqueById(requirements, requirementId);
      if (requirementMatches.length !== 1) return fail('The submission requirement must resolve uniquely inside this workspace.');
      const requirement = requirementMatches[0];
      const clientLink = normalizeClientLink(requirement, clients);
      if (clientLink.error) return fail(clientLink.error);
      const clientId = previous ? idOf(previous.clientId) : clientLink.clientId;
      if (previous && clientId && clientId !== clientLink.clientId) return fail('A submitted requirement cannot be moved to another client.');
      const pairKey = candidateId + '\u0000' + requirementId;
      const requestedNotes = safeNote(source.notes ?? previous?.notes ?? '');
      if (requestedNotes.length > 1000) return fail('Submission notes must be 1,000 characters or fewer.');
      let stage = String(source.stage || previous?.stage || 'Submitted').trim();

      if (!previous) {
        if (source.stageHistory != null || source.createdAt != null || source.createdBy != null
          || source.createdByName != null || source.updatedAt != null || source.updatedBy != null
          || source.updatedByName != null || source.submittedAt != null || source.version != null || source.serverCreated != null) {
          return fail('Submission audit fields are server-generated and cannot be supplied by the browser.');
        }
        if (stage !== 'Submitted') return fail('A new candidate submission must start in Submitted stage.');
        if (!hasCurrentCandidateConsentEvidence(candidate) || !validDateOnly(candidate.consentDate) || candidate.consentDate > today) {
          return fail('A valid, dated Captured candidate consent is required before a recruitment submission.');
        }
        if (!requirementIsOpen(requirement)) return fail('Candidates can only be submitted to an open requirement.');
        if (!clientId) return fail('A requirement must be linked to a workspace client before receiving candidates.');
        if (previousSubmissions.some((row) => row.candidateId === candidateId && idOf(row.submission?.requirementId) === requirementId)
          || seenPairs.has(pairKey)) return fail('This candidate already has a submission for the selected requirement.');
        seenPairs.add(pairKey);
        const recruiterId = idOf(source.recruiterId || candidate.recruiterId || requirement.recruiterId);
        const vendorId = idOf(source.vendorId || candidate.vendorId);
        let recruiterName = String(source.recruiter || candidate.recruiter || '').trim();
        let vendorName = String(source.vendorName || candidate.vendorName || '').trim();
        if (recruiterId) {
          const matches = uniqueById(recruiters, recruiterId);
          if (matches.length !== 1 || (matches[0].status && normalize(matches[0].status) !== 'active')) {
            return fail('The assigned recruiter must be active and belong to this workspace.');
          }
          recruiterName = String(matches[0].name || recruiterName).trim();
        }
        if (vendorId) {
          const matches = uniqueById(vendors, vendorId);
          if (matches.length !== 1 || (matches[0].status && normalize(matches[0].status) !== 'active')) {
            return fail('The source vendor must be active and belong to this workspace.');
          }
          vendorName = String(matches[0].name || vendorName).trim();
        } else if (normalize(candidate.source || source.source).startsWith('vendor')) {
          return fail('A vendor-sourced submission must reference an active workspace vendor.');
        }
        const eventId = idOf(idFactory());
        if (!eventId) return fail('A pipeline event ID could not be generated.', 503);
        const event = { id: eventId, action: 'submitted', fromStage: '', stage: 'Submitted', actorId, actorName, at, notes: requestedNotes };
        const record = {
          ...source, id: submissionId, requirementId, requirementCode: String(requirement.recordCode || ''),
          requirement: String(requirement.role || ''), clientId, client: clientLink.client,
          recruiterId: recruiterId || null, recruiter: recruiterName, vendorId: vendorId || null,
          vendorName, source: String(candidate.source || source.source || 'Direct').trim().slice(0, 80),
          stage: 'Submitted', notes: requestedNotes, submittedAt: at, createdAt: at, createdBy: actorId,
          createdByName: actorName, updatedAt: at, updatedBy: actorId, updatedByName: actorName,
          version: 1, serverCreated: true, stageHistory: [event],
        };
        outputRows.push(record);
        events.push(pipelineEvent(event, candidateId, requirementId, clientId, submissionId));
        changedSubmissions.push(normalizedSubmission(record, candidateId));
        changedRequirementIds.add(requirementId);
        continue;
      }

      const immutableFields = ['requirementId', 'requirementCode', 'requirement', 'clientId', 'client', 'recruiterId', 'recruiter', 'vendorId', 'vendorName', 'source', 'submittedAt', 'createdAt', 'createdBy', 'createdByName'];
      for (const field of immutableFields) {
        if (hasOwn(source, field) && String(source[field] ?? '') !== String(previous[field] ?? '')) {
          return fail('Submission ' + field + ' is immutable after creation.');
        }
      }
      for (const field of ['createdAt', 'createdBy', 'createdByName', 'submittedAt', 'version', 'updatedAt', 'updatedBy', 'updatedByName', 'serverCreated']) {
        if (hasOwn(source, field) && String(source[field] ?? '') !== String(previous[field] ?? '')) {
          return fail('Submission ' + field + ' is server-managed.');
        }
      }
      if (hasOwn(source, 'stageHistory') && JSON.stringify(source.stageHistory) !== JSON.stringify(previous.stageHistory || [])) {
        return fail('Submission stage history is append-only and cannot be changed by the browser.');
      }
      const recruiterId = idOf(previous.recruiterId);
      const vendorId = idOf(previous.vendorId);
      const sourceName = String(previous.source || 'Direct');
      if (idOf(source.recruiterId || previous.recruiterId) !== recruiterId
        || idOf(source.vendorId || previous.vendorId) !== vendorId
        || String(source.source || previous.source || 'Direct') !== sourceName) {
        return fail('Submission recruiter, vendor and source attribution are immutable.');
      }
      if (idOf(previous.clientId) && idOf(previous.clientId) !== clientLink.clientId) {
        return fail('Submission client attribution is immutable.');
      }
      const previousStage = String(previous.stage || 'Submitted');
      if (!STAGES.has(previousStage)) return fail('The existing submission has an unsupported legacy stage and cannot be changed.');
      const consentWithdrawn = candidate.consentStatus === 'Withdrawn';
      const requestedStage = stage;
      let automaticWithdrawal = false;
      if (consentWithdrawn && ACTIVE_STAGES.has(previousStage)) {
        if (requestedStage !== previousStage && requestedStage !== 'Withdrawn') {
          return fail('Candidate consent was withdrawn; the submission can only be withdrawn, not progressed.');
        }
        stage = 'Withdrawn';
        automaticWithdrawal = true;
      }
      if (TERMINAL_STAGES.has(previousStage) && (stage !== previousStage || requestedNotes !== safeNote(previous.notes))) {
        return fail('Placed, rejected and withdrawn submissions are immutable.');
      }
      if (stage !== previousStage && !TRANSITIONS[previousStage]?.has(stage)) {
        return fail('Submission stage must follow the allowed recruitment pipeline.');
      }
      if (stage !== previousStage && stage !== 'Withdrawn' && stage !== 'Rejected'
        && (candidate.consentStatus !== 'Captured' || !validDateOnly(candidate.consentDate) || candidate.consentDate > today)) {
        return fail('Valid dated candidate consent is required before progressing a submission.');
      }
      if (stage === 'Placed' && !joinedPlacementExists(nextWorkspace, candidateId, requirementId)) {
        return fail('A submission can move to Placed only after its linked placement is Joined.');
      }
      const stageChanged = stage !== previousStage;
      const notesChanged = requestedNotes !== safeNote(previous.notes);
      if (!stageChanged && !notesChanged) {
        outputRows.push(previous);
        continue;
      }
      const eventId = idOf(idFactory());
      if (!eventId) return fail('A pipeline event ID could not be generated.', 503);
      const action = automaticWithdrawal ? 'consent_withdrawn' : stageChanged ? 'stage_changed' : 'notes_updated';
      const event = { id: eventId, action, fromStage: previousStage, stage, actorId, actorName, at, notes: requestedNotes };
      const history = [...(Array.isArray(previous.stageHistory) ? previous.stageHistory : []), event];
      const record = {
        ...previous, stage, notes: requestedNotes, updatedAt: at, updatedBy: actorId, updatedByName: actorName,
        version: Math.max(1, Number(previous.version) || 1) + 1, stageHistory: history,
      };
      outputRows.push(record);
      events.push(pipelineEvent(event, candidateId, requirementId, idOf(previous.clientId), submissionId));
      changedSubmissions.push(normalizedSubmission(record, candidateId));
      changedRequirementIds.add(requirementId);
    }

    for (const old of previousRows) {
      if (!seenForCandidate.has(idOf(old?.id))) return fail('Candidate submissions cannot be deleted; preserve their pipeline history.');
    }
    outputCandidates.push({ ...candidate, submissions: outputRows });
  }

  for (const previousCandidate of previousCandidates) {
    const candidateId = idOf(previousCandidate?.id);
    if (Array.isArray(previousCandidate?.submissions) && previousCandidate.submissions.length && !candidateIds.has(candidateId)) {
      return fail('A candidate with submission history cannot be deleted or re-keyed.');
    }
  }
  for (const old of previousSubmissions) {
    const requirementId = idOf(old.submission?.requirementId);
    const matches = uniqueById(requirements, requirementId);
    if (matches.length !== 1) return fail('A requirement with submission history cannot be deleted.');
    const oldRequirement = uniqueById(previousWorkspace?.requirements, requirementId)[0];
    if (oldRequirement && idOf(oldRequirement.clientId) && idOf(oldRequirement.clientId) !== idOf(matches[0].clientId)) {
      return fail('A requirement with submission history cannot be reassigned to another client.');
    }
    if (idOf(old.submission?.clientId) && uniqueById(clients, idOf(old.submission.clientId)).length !== 1) {
      return fail('The client linked to an existing submission must remain in this workspace.');
    }
  }

  const allOutputSubmissions = outputCandidates.flatMap((candidate) =>
    (candidate.submissions || []).map((submission) => ({ candidateId: idOf(candidate.id), submission })));
  const outputRequirements = requirements.map((requirement) => {
    const requirementId = idOf(requirement.id);
    if (!changedRequirementIds.has(requirementId) || !requirementIsOpen(requirement)) return requirement;
    const rows = allOutputSubmissions.filter((row) => idOf(row.submission.requirementId) === requirementId);
    const placedCount = rows.filter((row) => ['Placed', 'Joined'].includes(row.submission.stage)).length;
    const openings = Math.max(1, Number(requirement.openings) || 1);
    let status = '';
    if (placedCount >= openings) status = 'Filled';
    else if (rows.some((row) => ['Offer', 'Offered'].includes(row.submission.stage))) status = 'Offer';
    else if (rows.some((row) => ['Interview', 'Selected'].includes(row.submission.stage))) status = 'Interview';
    else if (rows.some((row) => ACTIVE_STAGES.has(row.submission.stage))) status = 'Candidates Submitted';
    return status ? { ...requirement, status } : requirement;
  });

  return { ok: true, workspace: { ...nextWorkspace, candidates: outputCandidates, requirements: outputRequirements }, events, changedSubmissions };
}
