const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const OFFER_STATUSES = new Set(['Offer Draft', 'Offer Extended', 'Offer Accepted', 'Joined', 'Replacement', 'Cancelled']);
const CASE_STATUSES = new Set(['Not applicable', 'Reported', 'Under review', 'Replacement in progress', 'Resolved', 'Declined']);

const same = (left, right) => JSON.stringify(left ?? null) === JSON.stringify(right ?? null);
const idOf = (value) => value == null ? '' : String(value);
const clean = (value, max = 500) => {
  const result = String(value ?? '').trim();
  if (result.length > max) throw new Error('A placement field exceeds its allowed length.');
  return result;
};

function validDateOnly(value, optional = true) {
  if (value == null || value === '') return optional;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00.000Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function validTimestamp(value) {
  if (typeof value !== 'string' || !value.trim()) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString() === value;
}

function moneyMinor(value) {
  if (value == null || value === '') return null;
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0 || Math.abs(amount * 100 - Math.round(amount * 100)) > 0.000001) {
    throw new Error('Placement salary and fee values must be non-negative amounts with at most two decimal places.');
  }
  const minor = Math.round(amount * 100);
  if (!Number.isSafeInteger(minor)) throw new Error('Placement salary or fee exceeds the supported amount.');
  return minor;
}

function uniqueRecord(rows, id) {
  if (!Array.isArray(rows) || !id) return null;
  const matches = rows.filter((row) => idOf(row?.id) === String(id));
  return matches.length === 1 ? matches[0] : null;
}

function validatePlacementWorkspaceLinks(placement, workspace, candidateId, clientId) {
  const candidate = uniqueRecord(workspace.candidates, candidateId);
  const client = uniqueRecord(workspace.clients, clientId);
  const normalize = (value) => String(value ?? '').trim().toLocaleLowerCase();
  if (!candidate || normalize(candidate.name) !== normalize(placement.candidate)) {
    throw new Error('The placement candidate ID must resolve to the matching candidate in this workspace.');
  }
  const clientName = client?.company || client?.name || '';
  if (!client || normalize(clientName) !== normalize(placement.client)) {
    throw new Error('The placement client ID must resolve to the matching client in this workspace.');
  }
  if (placement.requirementId) {
    const requirement = uniqueRecord(workspace.requirements, placement.requirementId);
    const requirementClientMatches = requirement && (
      requirement.clientId
        ? idOf(requirement.clientId) === clientId
        : normalize(requirement.client) === normalize(clientName)
    );
    if (!requirement || !requirementClientMatches || (placement.role && normalize(requirement.role) !== normalize(placement.role))) {
      throw new Error('The placement requirement must belong to the selected client and role in this workspace.');
    }
  }
  if (placement.recruiterId && !uniqueRecord(workspace.workspaceData?.Recruiters, placement.recruiterId)) {
    throw new Error('The placement recruiter ID must resolve to a recruiter in this workspace.');
  }
  if (placement.vendorId && !uniqueRecord(workspace.workspaceData?.Vendors, placement.vendorId)) {
    throw new Error('The placement vendor ID must resolve to a vendor in this workspace.');
  }
}

function historyRows(history, previousHistory, placementId, kind) {
  if (!Array.isArray(history)) return [];
  const previousLegacy = new Set((Array.isArray(previousHistory) ? previousHistory : []).map((event) => JSON.stringify(event)));
  const seen = new Set();
  const result = [];
  for (const event of history) {
    if (!event || typeof event !== 'object' || Array.isArray(event)) throw new Error('Placement history contains an invalid event.');
    const eventId = idOf(event.id);
    const legacyEvent = previousLegacy.has(JSON.stringify(event));
    if (!UUID_PATTERN.test(eventId)) {
      if (legacyEvent) continue;
      throw new Error('A new placement history event must have a server-generated UUID.');
    }
    if (seen.has(eventId)) throw new Error('Placement history contains duplicate event IDs.');
    seen.add(eventId);
    const actorId = clean(event.actorId, 128);
    const actorName = clean(event.actorName, 120);
    const occurredAt = event.at;
    if (!actorId || !actorName || !validTimestamp(occurredAt)) {
      if (legacyEvent) continue;
      throw new Error('Placement history actor and timestamp must be server-generated.');
    }
    if (kind === 'offer') {
      if (event.action !== 'document_completed' || !event.documentId) throw new Error('Offer-document history contains an unsupported event.');
      result.push({
        event_id: eventId,
        placement_id: placementId,
        document_id: clean(event.documentId, 100),
        action: event.action,
        label: clean(event.label, 120),
        actor_id: actorId,
        actor_name: actorName,
        occurred_at: occurredAt,
      });
    } else {
      if (!['reported', 'status_changed', 'note_added'].includes(event.action)) throw new Error('Replacement history contains an unsupported event.');
      result.push({
        event_id: eventId,
        placement_id: placementId,
        action: event.action,
        from_status: clean(event.fromStatus, 40),
        to_status: clean(event.toStatus, 40),
        reason: clean(event.reason, 1000),
        requested_resolution: clean(event.requestedResolution, 40),
        note: clean(event.note, 1000),
        resolution_notes: clean(event.resolutionNotes, 1000),
        actor_id: actorId,
        actor_name: actorName,
        occurred_at: occurredAt,
      });
    }
  }
  return result;
}

/**
 * Convert server-validated workspace placements into tenant-scoped relational
 * projections. Only changed placements are sent; all their current checklist
 * rows and previously unseen append-only events are included for idempotent
 * backfill/replay. No browser-supplied actor or timestamp is trusted here.
 */
export function toPlacementPersistenceRows({
  previousWorkspace,
  workspace,
  actor,
  at,
}) {
  if (!workspace || typeof workspace !== 'object' || Array.isArray(workspace)) throw new Error('Placement workspace is invalid.');
  if (!actor?.id || !actor?.name) throw new Error('An authenticated placement actor is required.');
  if (!validTimestamp(at)) throw new Error('Placement persistence requires a server timestamp.');
  const nextRows = workspace.workspaceData?.Placements;
  const previousRows = Array.isArray(previousWorkspace?.workspaceData?.Placements)
    ? previousWorkspace.workspaceData.Placements : [];
  if (!Array.isArray(nextRows)) throw new Error('Placement records must be a list.');
  const previousById = new Map(previousRows.map((row) => [idOf(row?.id), row]));
  const nextById = new Map();
  for (const row of nextRows) {
    const id = idOf(row?.id).trim();
    if (!id || id.length > 100 || nextById.has(id)) throw new Error('Placement IDs must be present, bounded and unique.');
    nextById.set(id, row);
  }

  const changedPlacements = [...nextById.entries()]
    .filter(([id, row]) => !previousById.has(id) || !same(previousById.get(id), row));
  const deletedPlacementIds = [];
  for (const [id, previous] of previousById) {
    if (nextById.has(id)) continue;
    const hasOfferHistory = Array.isArray(previous.offerChecklistHistory) && previous.offerChecklistHistory.length > 0;
    const hasGuaranteeHistory = Array.isArray(previous.replacementCaseHistory) && previous.replacementCaseHistory.length > 0;
    const hasCase = (previous.replacementCaseStatus || 'Not applicable') !== 'Not applicable' || Boolean(previous.replacementCaseId);
    if (['Joined', 'Replacement'].includes(previous.status) || hasOfferHistory || hasGuaranteeHistory || hasCase) {
      throw new Error('A placement with joining, offer-document or replacement history cannot be deleted.');
    }
    deletedPlacementIds.push(id);
  }

  const placementRows = [];
  const offerDocumentRows = [];
  const offerDocumentEvents = [];
  const guaranteeRows = [];
  const guaranteeEvents = [];

  for (const [id, placement] of changedPlacements) {
    const previous = previousById.get(id) || null;
    const candidateId = clean(placement.candidateId, 128);
    const clientId = clean(placement.clientId, 128);
    if (!candidateId || !clientId) throw new Error('A relational placement must resolve to candidate and client record IDs before it can be changed.');
    validatePlacementWorkspaceLinks(placement, workspace, candidateId, clientId);
    if (!OFFER_STATUSES.has(placement.status)) throw new Error('A changed placement must have a supported offer/placement status.');
    if (!validDateOnly(placement.offerDate) || !validDateOnly(placement.joiningDate) || !validDateOnly(placement.guaranteeUntil)) {
      throw new Error('Placement offer, joining and guarantee dates must be canonical calendar dates.');
    }
    const currency = String(placement.currency || placement.currencyCode || 'INR').trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(currency)) throw new Error('Placement currency must be an ISO 4217 code.');
    const guaranteeDays = Number(placement.guaranteeDays || 0);
    if (!Number.isInteger(guaranteeDays) || guaranteeDays < 0 || guaranteeDays > 3650) throw new Error('Replacement guarantee days must be between 0 and 3,650.');
    const createdAt = validTimestamp(placement.createdAt) ? placement.createdAt : at;
    const updatedAt = validTimestamp(placement.updatedAt) ? placement.updatedAt : at;
    const createdBy = clean(placement.createdBy || actor.id, 128);
    const updatedBy = clean(placement.updatedBy || actor.id, 128);
    const recordCode = clean(placement.recordCode || placement.code || id, 40);
    const snapshot = { ...placement };

    placementRows.push({
      placement_id: id,
      record_code: recordCode,
      candidate_record_id: candidateId,
      candidate_name: clean(placement.candidate, 200),
      client_record_id: clientId,
      client_name: clean(placement.client, 200),
      requirement_record_id: clean(placement.requirementId, 128) || null,
      requirement_role: clean(placement.role, 200),
      recruiter_id: clean(placement.recruiterId, 128) || null,
      recruiter_name: clean(placement.recruiter, 200),
      vendor_id: clean(placement.vendorId, 128) || null,
      vendor_name: clean(placement.vendor, 200),
      status: placement.status,
      offer_date: placement.offerDate || null,
      joining_date: placement.joiningDate || null,
      offer_amount_minor: moneyMinor(placement.offerAmount),
      fee_amount_minor: moneyMinor(placement.fee),
      currency,
      guarantee_days: guaranteeDays,
      guarantee_until: placement.guaranteeUntil || null,
      snapshot,
      created_at: createdAt,
      created_by: createdBy,
      updated_at: updatedAt,
      updated_by: updatedBy,
    });

    if (placement.offerChecklist != null && !Array.isArray(placement.offerChecklist)) {
      throw new Error('Offer documents must be stored as a structured checklist.');
    }
    const checklist = Array.isArray(placement.offerChecklist) ? placement.offerChecklist : [];
    const seenDocumentIds = new Set();
    const seenLabels = new Set();
    for (const item of checklist) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('Offer-document checklist contains an invalid item.');
      const documentId = clean(item.id, 100);
      const label = clean(item.label, 120);
      if (!documentId || !label || seenDocumentIds.has(documentId) || seenLabels.has(label.toLocaleLowerCase())) {
        throw new Error('Offer-document IDs and labels must be present and unique.');
      }
      seenDocumentIds.add(documentId);
      seenLabels.add(label.toLocaleLowerCase());
      if (typeof item.required !== 'boolean' || typeof item.done !== 'boolean') throw new Error('Offer-document required/completed flags must be boolean.');
      const completedAt = item.done ? item.completedAt : null;
      const completedBy = item.done ? clean(item.completedBy, 128) : null;
      if (item.done && (!validTimestamp(completedAt) || !completedBy)) throw new Error('Completed offer documents need server-stamped actor and timestamp metadata.');
      if (!item.done && (item.completedAt || item.completedBy)) throw new Error('Incomplete offer documents cannot carry completion metadata.');
      offerDocumentRows.push({
        placement_id: id,
        document_id: documentId,
        label,
        required: item.required,
        is_completed: item.done,
        completed_at: completedAt,
        completed_by: completedBy,
      });
    }
    offerDocumentEvents.push(...historyRows(
      placement.offerChecklistHistory,
      previous?.offerChecklistHistory,
      id,
      'offer',
    ));

    const caseStatus = placement.replacementCaseStatus || 'Not applicable';
    if (!CASE_STATUSES.has(caseStatus)) throw new Error('Replacement case status is invalid.');
    if (['Joined', 'Replacement'].includes(placement.status) || caseStatus !== 'Not applicable') {
      if (!validDateOnly(placement.joiningDate, false)) throw new Error('A replacement guarantee requires a valid joining date.');
      guaranteeRows.push({
        placement_id: id,
        candidate_record_id: candidateId,
        client_record_id: clientId,
        requirement_record_id: clean(placement.requirementId, 128) || null,
        guarantee_start_date: placement.joiningDate,
        guarantee_end_date: placement.guaranteeUntil || null,
        guarantee_days: guaranteeDays,
        case_id: clean(placement.replacementCaseId, 100) || null,
        case_status: caseStatus,
        reported_at: placement.replacementReportedAt || null,
        opened_at: placement.replacementOpenedAt || null,
        opened_by: clean(placement.replacementOpenedBy, 128) || null,
        updated_at: placement.replacementUpdatedAt || updatedAt,
        updated_by: clean(placement.replacementUpdatedBy, 128) || updatedBy,
        closed_at: placement.replacementClosedAt || null,
        closed_by: clean(placement.replacementClosedBy, 128) || null,
        claim_reason: clean(placement.replacementReason, 1000),
        requested_resolution: clean(placement.requestedResolution, 40),
        resolution_notes: clean(placement.resolutionNotes, 1000),
        replacement_notes: clean(placement.replacementNotes, 1000),
        terms_snapshot: {
          candidateId,
          clientId,
          requirementId: clean(placement.requirementId, 128) || null,
          role: clean(placement.role, 200),
          joiningDate: placement.joiningDate,
          guaranteeDays,
          guaranteeUntil: placement.guaranteeUntil || null,
          fee: placement.fee ?? null,
          currency,
        },
      });
    }
    guaranteeEvents.push(...historyRows(
      placement.replacementCaseHistory,
      previous?.replacementCaseHistory,
      id,
      'guarantee',
    ));

  }

  return {
    hasChanges: changedPlacements.length > 0 || deletedPlacementIds.length > 0,
    placementRows,
    offerDocumentRows,
    offerDocumentEvents,
    guaranteeRows,
    guaranteeEvents,
    deletedPlacementIds,
  };
}
