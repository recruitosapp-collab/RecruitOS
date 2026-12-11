const DEFAULT_OFFER_DOCUMENTS = [
  'Offer letter',
  'Compensation details',
  'Joining date confirmation',
  'Identity proof',
  'Education documents',
  'Background verification',
  'Employment agreement',
];

const OFFER_STATUSES = new Set(['Offer Draft', 'Offer Extended', 'Offer Accepted', 'Joined', 'Replacement', 'Cancelled']);
const TRANSITIONS = {
  'Offer Draft': new Set(['Offer Extended', 'Cancelled']),
  'Offer Extended': new Set(['Offer Accepted', 'Cancelled']),
  'Offer Accepted': new Set(['Joined', 'Cancelled']),
  Joined: new Set(['Replacement']),
  Replacement: new Set(),
  Cancelled: new Set(),
};
const JOINED_LOCKED_FIELDS = [
  'candidateId', 'candidate', 'clientId', 'client', 'requirementId', 'role',
  'recruiterId', 'vendorId', 'offerDate', 'offerAmount', 'joiningDate', 'fee',
  'guaranteeDays', 'guaranteeUntil',
];

const fail = (error, status = 400) => ({ ok: false, error, status });
const idOf = (value) => value == null ? '' : String(value);
const hasValue = (value) => value !== null && value !== undefined && value !== '';
const changed = (left, right) => JSON.stringify(left ?? null) !== JSON.stringify(right ?? null);
const normalize = (value) => String(value ?? '').trim().toLocaleLowerCase();

function validDateOnly(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00.000Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function validTimestamp(value) {
  if (typeof value !== 'string' || !value.trim()) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString() === value;
}

function validMoney(value) {
  if (!hasValue(value)) return true;
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0 && Math.abs(amount * 100 - Math.round(amount * 100)) < 0.000001;
}

function asChecklist(value) {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') return value.split(',').map((label) => label.trim()).filter(Boolean);
  if (value == null) return [];
  return null;
}

function previousMatch(previousItems, entry) {
  const requestedId = entry && typeof entry === 'object' ? idOf(entry.id) : '';
  const requestedLabel = normalize(typeof entry === 'string' ? entry : entry?.label);
  if (requestedId) {
    const byId = previousItems.map((item, index) => ({ item, index }))
      .filter(({ item }) => item && typeof item === 'object' && idOf(item.id) === requestedId);
    if (byId.length > 1) return { ambiguous: true };
    if (byId.length === 1) return byId[0];
  }
  if (!requestedLabel) return null;
  const byLabel = previousItems.map((item, index) => ({ item, index }))
    .filter(({ item }) => normalize(typeof item === 'string' ? item : item?.label) === requestedLabel);
  if (byLabel.length > 1) return { ambiguous: true };
  return byLabel[0] || null;
}

function workspaceIsEmpty(workspace) {
  if (!workspace) return true;
  for (const key of ['clients', 'requirements', 'candidates', 'interviews']) {
    if (Array.isArray(workspace[key]) && workspace[key].length) return false;
  }
  return Object.values(workspace.workspaceData || {}).every((value) => !Array.isArray(value) || value.length === 0);
}

function linkedRecord(rows, id, fallback, nameFields) {
  if (!Array.isArray(rows)) return null;
  if (hasValue(id)) {
    const matches = rows.filter((row) => idOf(row?.id) === String(id));
    if (matches.length !== 1) return null;
    const record = matches[0];
    if (fallback && !nameFields.some((field) => normalize(record?.[field]) === normalize(fallback))) return null;
    return record;
  }
  if (!fallback) return null;
  const matches = rows.filter((row) => nameFields.some((field) => normalize(row?.[field]) === normalize(fallback)));
  return matches.length === 1 ? matches[0] : null;
}

function validatePlacementLinks(placement, workspace, isNew) {
  const candidate = linkedRecord(workspace.candidates, placement.candidateId, placement.candidate, ['name']);
  if (!candidate) return 'A placement must link to one candidate record in this workspace using its record ID.';
  const client = linkedRecord(workspace.clients, placement.clientId, placement.client, ['company', 'name']);
  if (!client) return 'A placement must link to one client record in this workspace using its record ID.';
  if (isNew && (!hasValue(placement.candidateId) || !hasValue(placement.clientId))) {
    return 'A new placement must use the selected candidate and client record IDs.';
  }
  if (hasValue(placement.requirementId)) {
    const requirement = linkedRecord(workspace.requirements, placement.requirementId, '', ['role']);
    if (!requirement) return 'The linked requirement could not be found in this workspace.';
    const requirementClientMatches = hasValue(requirement.clientId)
      ? idOf(requirement.clientId) === idOf(client.id)
      : normalize(requirement.client) === normalize(client.company || client.name);
    if (!requirementClientMatches || (placement.role && normalize(requirement.role) !== normalize(placement.role))) {
      return 'The placement requirement must belong to the selected client and role.';
    }
  }
  if (hasValue(placement.recruiterId) && !linkedRecord(workspace.workspaceData?.Recruiters, placement.recruiterId, '', ['name'])) {
    return 'The linked recruiter could not be found in this workspace.';
  }
  if (hasValue(placement.vendorId) && !linkedRecord(workspace.workspaceData?.Vendors, placement.vendorId, '', ['name'])) {
    return 'The linked vendor could not be found in this workspace.';
  }
  return '';
}

function normalizeChecklist(placement, previous, actor, at, idFactory) {
  const previousItems = asChecklist(previous?.offerChecklist) || [];
  const previousChecklistMissing = Boolean(previous && (!Array.isArray(previous.offerChecklist) || previousItems.length === 0)
    && ['Offer Draft', 'Offer Extended', 'Offer Accepted'].includes(previous.status));
  let raw = placement.offerChecklist;
  if (raw == null && previous && previous.offerChecklist == null && !previousChecklistMissing) {
    return { items: null, history: Array.isArray(previous.offerChecklistHistory) ? previous.offerChecklistHistory : [], changed: false };
  }
  if (raw == null && previous) raw = previous.offerChecklist;
  let entries = asChecklist(raw);
  if (!entries) return { error: 'Offer documents must be stored as a checklist.' };
  if (entries.length === 0 && ((!previous && placement.status === 'Offer Draft') || previousChecklistMissing)) {
    entries = DEFAULT_OFFER_DOCUMENTS.map((label) => ({ label, required: true, done: false }));
  }
  if (previousChecklistMissing && previous.status !== 'Offer Draft') {
    const isDefaultChecklist = entries.length === DEFAULT_OFFER_DOCUMENTS.length && entries.every((entry, index) => {
      const label = typeof entry === 'string' ? entry : entry?.label;
      const required = typeof entry === 'object' && entry && typeof entry.required === 'boolean' ? entry.required : true;
      const done = typeof entry === 'object' && entry ? entry.done === true : false;
      return normalize(label) === normalize(DEFAULT_OFFER_DOCUMENTS[index]) && required && !done;
    });
    if (!isDefaultChecklist) return { error: 'A legacy extended offer must first be initialized with the standard required document checklist.' };
  }
  if (entries.length > 30) return { error: 'A placement can contain no more than 30 offer-document checklist items.' };
  if (!previous && placement.status === 'Offer Draft' && entries.length === 0) return { error: 'A new offer draft needs at least one required document.' };

  const actorId = idOf(actor?.id || actor?.userId);
  const actorName = String(actor?.name || 'Workspace user');
  const seenIds = new Set();
  const seenLabels = new Set();
  const matchedPrevious = new Set();
  const events = [];
  const items = [];

  for (const entry of entries) {
    if (typeof entry !== 'string' && (!entry || typeof entry !== 'object' || Array.isArray(entry))) {
      return { error: 'Each offer-document item must be a structured record.' };
    }
    const label = String(typeof entry === 'string' ? entry : entry.label ?? '').trim();
    if (!label || label.length > 120) return { error: 'Offer-document labels must contain 1–120 characters.' };
    const match = previousMatch(previousItems, entry);
    if (match?.ambiguous) return { error: 'Offer-document checklist contains ambiguous legacy items; resolve duplicate labels before editing.' };
    const old = match?.item || null;
    if (match) matchedPrevious.add(match.index);
    const oldObject = old && typeof old === 'object' ? old : {};
    const oldLabel = String(typeof old === 'string' ? old : oldObject.label || '').trim();
    const oldRequired = typeof oldObject.required === 'boolean' ? oldObject.required : true;
    const oldDone = typeof oldObject.done === 'boolean' ? oldObject.done : false;
    const required = typeof entry === 'object' && Object.hasOwn(entry, 'required') ? entry.required : oldRequired;
    const requestedDone = typeof entry === 'object' && Object.hasOwn(entry, 'done') ? entry.done : oldDone;

    if (typeof required !== 'boolean' || typeof requestedDone !== 'boolean') {
      return { error: 'Offer-document required and completion flags must be boolean values.' };
    }
    if (old && typeof old === 'object' && hasValue(entry.id) && hasValue(old.id) && idOf(entry.id) !== idOf(old.id)) {
      return { error: 'Offer-document IDs are server-assigned and cannot be changed.' };
    }
    if (!old && requestedDone) return { error: 'New offer documents cannot be marked complete before they are saved.' };
    if (oldDone && !requestedDone) return { error: 'A completed offer document cannot be reopened.' };
    if (oldDone && (label !== oldLabel || required !== oldRequired)) {
      return { error: 'Completed offer-document labels and required flags cannot be changed.' };
    }
    if (previous && previous.status !== 'Offer Draft' && old && (label !== oldLabel || required !== oldRequired)) {
      return { error: 'Offer-document definitions are locked after an offer is extended.' };
    }
    if (previous && previous.status !== 'Offer Draft' && !old && !previousChecklistMissing) {
      return { error: 'New offer documents cannot be added after an offer is extended.' };
    }
    if (previous && ['Joined', 'Replacement', 'Cancelled'].includes(previous.status) && requestedDone !== oldDone) {
      return { error: 'Offer-document completion is locked after joining or cancellation.' };
    }

    if (!old && previous && previous.status !== 'Offer Draft' && !previousChecklistMissing) {
      return { error: 'Offer-document definitions are locked after an offer is extended.' };
    }
    let id = old && typeof old === 'object' && hasValue(old.id) ? idOf(old.id) : '';
    if (!id) id = idFactory();
    if (!id || id.length > 100) return { error: 'A secure offer-document ID could not be generated.' };
    if (seenIds.has(id)) return { error: 'Offer-document IDs must be unique within a placement.' };
    const labelKey = label.toLocaleLowerCase();
    if (seenLabels.has(labelKey)) return { error: 'Offer-document labels must be unique within a placement.' };
    seenIds.add(id);
    seenLabels.add(labelKey);

    let completedAt = '';
    let completedBy = '';
    if (oldDone) {
      completedAt = validTimestamp(oldObject.completedAt)
        ? oldObject.completedAt
        : (validTimestamp(previous?.updatedAt) ? previous.updatedAt : (validTimestamp(previous?.createdAt) ? previous.createdAt : at));
      completedBy = String(oldObject.completedBy || 'legacy-record');
      if (typeof entry === 'object' && ((hasValue(entry.completedAt) && entry.completedAt !== completedAt) || (hasValue(entry.completedBy) && entry.completedBy !== completedBy))) {
        return { error: 'Offer-document completion actor and time are server-managed and cannot be rewritten.' };
      }
    } else if (requestedDone) {
      if (!actorId) return { error: 'An authenticated actor is required to complete offer documents.' };
      completedAt = at;
      completedBy = actorId;
      const eventId = idFactory();
      if (!eventId) return { error: 'A secure offer-document audit ID could not be generated.' };
      events.push({ id: eventId, action: 'document_completed', documentId: id, label, actorId, actorName, at });
    } else if (typeof entry === 'object' && (hasValue(entry.completedAt) || hasValue(entry.completedBy))) {
      return { error: 'Incomplete offer documents cannot contain completion metadata.' };
    }

    items.push({ id, label, required, done: requestedDone, completedAt, completedBy });
  }

  if (previous && previous.status !== 'Offer Draft') {
    for (let index = 0; index < previousItems.length; index += 1) {
      if (!matchedPrevious.has(index)) return { error: 'Offer-document checklist items cannot be removed after an offer is extended.' };
    }
  } else if (previous) {
    for (let index = 0; index < previousItems.length; index += 1) {
      const old = previousItems[index];
      const oldDone = typeof old === 'object' && old ? old.done === true : false;
      if (oldDone && !matchedPrevious.has(index)) return { error: 'A completed offer document cannot be removed from the checklist.' };
    }
  }

  if (previous && ['Joined', 'Replacement', 'Cancelled'].includes(previous.status)) {
    const previousDone = previousItems.map((item) => typeof item === 'object' && item ? item.done === true : false);
    if (items.length !== previousItems.length || items.some((item, index) => item.done !== previousDone[index])) {
      return { error: 'Offer-document checklist is locked after joining or cancellation.' };
    }
  }

  const history = [...(Array.isArray(previous?.offerChecklistHistory) ? previous.offerChecklistHistory : []), ...events];
  if (history.length > 500) return { error: 'Offer-document audit history has reached its 500-event limit.' };
  return { items, history, events, changed: !previous || JSON.stringify(previousItems) !== JSON.stringify(items) };
}

export function applyOfferDocumentLifecycle(nextWorkspace, previousWorkspace = null, actor = null, options = {}) {
  if (!nextWorkspace || typeof nextWorkspace !== 'object' || Array.isArray(nextWorkspace)) return fail('Workspace data is invalid.');
  const nextData = nextWorkspace.workspaceData || {};
  const previousData = previousWorkspace?.workspaceData || {};
  if (!Array.isArray(nextData.Placements)) return fail('Placement records must be a list.');
  const previousPlacements = Array.isArray(previousData.Placements) ? previousData.Placements : [];
  const previousById = new Map(previousPlacements.map((item) => [idOf(item?.id), item]));
  const at = typeof options.at === 'string' && validTimestamp(options.at) ? options.at : new Date().toISOString();
  const idFactory = typeof options.idFactory === 'function' ? options.idFactory : () => globalThis.crypto?.randomUUID?.() || '';
  const bootstrapImport = Boolean(actor?.isOwner && workspaceIsEmpty(previousWorkspace));
  const seenIds = new Set();
  const nextIds = new Set();
  const placements = [];

  for (const placement of nextData.Placements) {
    if (!placement || typeof placement !== 'object' || Array.isArray(placement)) return fail('A placement record is invalid.');
    const placementId = idOf(placement.id).trim();
    if (!placementId || seenIds.has(placementId)) return fail('Placement IDs must be present and unique within the workspace.');
    seenIds.add(placementId);
    nextIds.add(placementId);
    const previous = previousById.get(placementId) || null;
    const isNew = !previous;
    const status = String(placement.status || '');
    if (!OFFER_STATUSES.has(status)) {
      if (isNew || previous?.status !== status) return fail('Choose a valid offer and placement status.');
      placements.push(placement);
      continue;
    }
    if (isNew && !bootstrapImport && status !== 'Offer Draft') return fail('A new placement must start at Offer Draft and follow the offer acceptance workflow.');
    if (previous && OFFER_STATUSES.has(previous.status) && status !== previous.status && !TRANSITIONS[previous.status]?.has(status)) {
      return fail('Offers must move Offer Draft → Offer Extended → Offer Accepted → Joined; cancellation is allowed before joining.');
    }
    if (previous && !OFFER_STATUSES.has(previous.status) && status !== previous.status) {
      return fail('A legacy placement must be reviewed before changing its offer or placement status.');
    }

    const joiningTransition = Boolean(previous && previous.status === 'Offer Accepted' && status === 'Joined');
    if (status === 'Joined' && !joiningTransition && !bootstrapImport && previous?.status !== 'Joined') {
      return fail('Confirm an accepted offer before marking the placement as Joined.');
    }
    if (status === 'Replacement' && (placement.replacementCaseStatus || 'Not applicable') === 'Not applicable') {
      return fail('A placement cannot enter Replacement status without a recorded replacement case.');
    }

    for (const field of ['offerDate', 'joiningDate']) {
      if (hasValue(placement[field]) && !validDateOnly(placement[field])) return fail('Placement ' + field + ' must be a valid calendar date.');
    }
    if (!validMoney(placement.offerAmount)) return fail('Offered salary must be a valid non-negative amount with no more than two decimal places.');
    const needsOfferDetails = ['Offer Extended', 'Offer Accepted'].includes(status) && (isNew || previous?.status !== status || changed(previous?.offerDate, placement.offerDate) || changed(previous?.offerAmount, placement.offerAmount));
    if (needsOfferDetails && (!validDateOnly(placement.offerDate) || !Number.isFinite(Number(placement.offerAmount)) || Number(placement.offerAmount) <= 0)) {
      return fail('An extended or accepted offer must include a valid offer date and positive offered salary.');
    }
    if (joiningTransition && (!validDateOnly(placement.offerDate) || !Number.isFinite(Number(placement.offerAmount)) || Number(placement.offerAmount) <= 0)) {
      return fail('Confirm the offer date and positive offered salary before joining.');
    }
    if (joiningTransition && !validDateOnly(placement.joiningDate)) return fail('Confirm a valid joining date before marking the placement as Joined.');
    if (placement.offerDate && placement.joiningDate && placement.offerDate > placement.joiningDate) return fail('The offer date cannot be later than the joining date.');

    const placementLinksChanged = !previous || [
      'candidateId', 'candidate', 'clientId', 'client', 'requirementId', 'recruiterId', 'vendorId',
    ].some((field) => changed(previous[field], placement[field]));
    if (isNew || placementLinksChanged) {
      const requireLinkedRecordIds = isNew && (!bootstrapImport || status === 'Offer Draft');
      const linkError = validatePlacementLinks(placement, nextWorkspace, requireLinkedRecordIds);
      if (linkError) return fail(linkError);
    }

    if (previous && ['Joined', 'Replacement'].includes(previous.status) && ['Joined', 'Replacement'].includes(status)) {
      for (const field of JOINED_LOCKED_FIELDS) {
        if (hasValue(previous[field]) && changed(previous[field], placement[field])) return fail('Joined placement ' + field + ' cannot be changed after joining is confirmed.');
      }
    }

    const checklist = normalizeChecklist(placement, previous, actor, at, idFactory);
    if (checklist.error) return fail(checklist.error);
    if (joiningTransition) {
      const requiredItems = (checklist.items || []).filter((item) => item.required);
      if (!requiredItems.length) return fail('At least one required offer document must be configured before joining.');
      if (requiredItems.some((item) => !item.done)) return fail('Complete every required offer document before confirming the placement as Joined.');
    }
    const nextPlacement = { ...placement };
    if (checklist.items !== null) nextPlacement.offerChecklist = checklist.items;
    if (checklist.history.length || previous?.offerChecklistHistory) nextPlacement.offerChecklistHistory = checklist.history;
    if (checklist.events?.length) nextPlacement.offerChecklistHistory = checklist.history;
    if (checklist.changed) {
      nextPlacement.updatedAt = at;
      nextPlacement.updatedBy = idOf(actor?.id || actor?.userId);
    } else if (previous) {
      nextPlacement.updatedAt = previous.updatedAt;
      nextPlacement.updatedBy = previous.updatedBy;
    } else {
      delete nextPlacement.updatedAt;
      delete nextPlacement.updatedBy;
    }
    placements.push(nextPlacement);
  }

  for (const previous of previousPlacements) {
    if (['Joined', 'Replacement'].includes(previous?.status) && !nextIds.has(idOf(previous.id))) {
      return fail('Joined placements and their replacement history cannot be deleted.');
    }
  }

  return { ok: true, workspace: { ...nextWorkspace, workspaceData: { ...nextData, Placements: placements } } };
}
