import { isValidRetentionDate } from './retentionDates.js';

export const CONSENT_METHODS = Object.freeze([
  'Candidate Portal',
  'Email',
  'WhatsApp',
  'Signed Form',
  'Recorded Call',
  'Other',
]);

export const CONSENT_PURPOSES = Object.freeze([
  'recruitment_and_job_matching',
  'sharing_profile_with_prospective_employers',
  'retaining_profile_for_future_opportunities',
]);

const CONSENT_FIELDS = [
  'consentStatus',
  'consentDate',
  'consentMethod',
  'consentPurposes',
  'consentNoticeVersion',
  'consentEvidenceReference',
  'consentCapturedAt',
  'consentCapturedBy',
  'consentWithdrawnAt',
  'consentWithdrawalReason',
  'consentWithdrawnBy',
  'consentHistory',
];

const hasOwn = (value, key) => Object.prototype.hasOwnProperty.call(value, key);
const clone = (value) => value === undefined ? undefined : structuredClone(value);
const makeId = () => globalThis.crypto.randomUUID();
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isDefaultConsentValue(field, value) {
  if (field === 'consentStatus') return value === 'Not captured';
  if (field === 'consentDate') return value === '';
  if (Array.isArray(value)) return value.length === 0;
  return value == null || value === '';
}

function hasConsentEvidence(candidate) {
  if (candidate.consentStatus && candidate.consentStatus !== 'Not captured') return true;
  if (candidate.consentDate) return true;
  return CONSENT_FIELDS.slice(2).some((field) => {
    const value = candidate[field];
    return Array.isArray(value) ? value.length > 0 : value != null && value !== '';
  });
}

/**
 * Consent evidence is changed only by the dedicated authenticated consent API.
 * Generic workspace PUTs may edit candidate profiles but cannot forge, erase or
 * rewrite the consent state or its append-only event history.
 */
export function enforceCandidateConsentBoundary(nextWorkspace, currentWorkspace) {
  if (!nextWorkspace || typeof nextWorkspace !== 'object' || Array.isArray(nextWorkspace)) {
    return { error: 'Workspace data is invalid.' };
  }
  if (!Array.isArray(nextWorkspace.candidates)) return { error: 'Candidate list is invalid.' };

  const currentCandidates = Array.isArray(currentWorkspace?.candidates) ? currentWorkspace.candidates : [];
  const existingById = new Map(currentCandidates
    .filter((candidate) => candidate?.id != null)
    .map((candidate) => [String(candidate.id), candidate]));
  const seen = new Set();
  const incomingCounts = new Map();
  const candidates = [];

  for (const candidate of nextWorkspace.candidates) {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
      return { error: 'Candidate record is invalid.' };
    }
    const id = candidate.id == null ? '' : String(candidate.id);
    if (id && seen.has(id)) return { error: 'Candidate IDs must be unique before consent can be updated.' };
    if (id) {
      seen.add(id);
      incomingCounts.set(id, (incomingCounts.get(id) || 0) + 1);
    }

    const previous = id ? existingById.get(id) : null;
    const safe = { ...candidate };
    if (previous) {
      for (const field of CONSENT_FIELDS) {
        if (hasOwn(candidate, field)
          && JSON.stringify(candidate[field] ?? null) !== JSON.stringify(previous[field] ?? null)
          && !(previous[field] == null && isDefaultConsentValue(field, candidate[field]))) {
          return { error: 'Candidate consent can only be changed through the dedicated consent workflow.' };
        }
        if (hasOwn(previous, field)) safe[field] = clone(previous[field]);
        else delete safe[field];
      }
    } else {
      if (hasConsentEvidence(candidate)) {
        return { error: 'Candidate consent can only be captured or withdrawn through the consent workflow.' };
      }
    }
    candidates.push(safe);
  }

  const currentCounts = new Map();
  for (const previous of currentCandidates) {
    if (previous?.id == null) continue;
    const id = String(previous.id);
    currentCounts.set(id, (currentCounts.get(id) || 0) + 1);
    if (currentCounts.get(id) > 1 && hasConsentEvidence(previous)) {
      return { error: 'Existing candidate IDs are ambiguous; resolve the duplicate records before changing consent.' };
    }
  }
  for (const previous of currentCandidates) {
    if (!hasConsentEvidence(previous)) continue;
    const id = previous?.id == null ? '' : String(previous.id);
    if (!id || (incomingCounts.get(id) || 0) < (currentCounts.get(id) || 0)) {
      return { error: 'Candidate records with consent evidence cannot be deleted or re-keyed through workspace updates.' };
    }
  }

  return { workspace: { ...nextWorkspace, candidates } };
}

function validationError(message, status = 400) {
  return { ok: false, status, error: message };
}

export function applyCandidateConsentAction(workspace, candidateId, input, actor, now = () => Date.now(), timeZone = 'Asia/Kolkata') {
  if (!workspace || typeof workspace !== 'object' || !Array.isArray(workspace.candidates)) {
    return validationError('Candidate workspace is unavailable.', 503);
  }
  const id = String(candidateId ?? '').trim();
  if (!id || !input || typeof input !== 'object' || Array.isArray(input)) {
    return validationError('Candidate consent request is invalid.');
  }
  if (!actor || typeof actor.id !== 'string' || !actor.id.trim()) {
    return validationError('Authenticated actor is required.', 401);
  }

  const matches = workspace.candidates.filter((candidate) => String(candidate?.id ?? '') === id);
  if (!matches.length) return validationError('Candidate was not found in this workspace.', 404);
  if (matches.length !== 1) return validationError('Candidate ID is ambiguous in this workspace.', 409);

  const candidate = matches[0];
  const history = candidate.consentHistory == null ? [] : candidate.consentHistory;
  if (!Array.isArray(history)) return validationError('Candidate consent history is invalid; review the record before changing consent.', 409);
  const idempotencyKey = typeof input.idempotencyKey === 'string' ? input.idempotencyKey.trim() : '';
  if (idempotencyKey && !UUID_PATTERN.test(idempotencyKey)) return validationError('Consent idempotency key must be a UUID.');
  if (idempotencyKey) {
    const existingEvent = history.find((event) => String(event?.id || '') === idempotencyKey);
    if (existingEvent) {
      const expectedAction = input.action === 'capture' ? 'captured' : input.action === 'withdraw' ? 'withdrawn' : '';
      const sameCapture = expectedAction === 'captured'
        && existingEvent.consentDate === input.consentDate
        && existingEvent.method === String(input.method || '').trim()
        && JSON.stringify(existingEvent.purposes || []) === JSON.stringify(input.purposes || [])
        && existingEvent.noticeVersion === String(input.noticeVersion || '').trim()
        && (existingEvent.evidenceReference || '') === String(input.evidenceReference || '').trim();
      const sameWithdrawal = expectedAction === 'withdrawn' && existingEvent.reason === String(input.reason || '').trim();
      if (existingEvent.action !== expectedAction || existingEvent.actorId !== actor.id || !(sameCapture || sameWithdrawal)) {
        return validationError('This consent idempotency key was already used for a different action.', 409);
      }
      return { ok: true, duplicate: true, workspace, candidate, interviews: Array.isArray(workspace.interviews) ? workspace.interviews : [], auditEvents: [] };
    }
  }
  const consentEventId = idempotencyKey || makeId();

  const timestamp = typeof now === 'function' ? now() : now;
  const atDate = new Date(timestamp);
  if (!Number.isFinite(atDate.getTime())) return validationError('Server time is unavailable.', 503);
  const at = atDate.toISOString();
  let today;
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(atDate);
    const part = (type) => parts.find((entry) => entry.type === type)?.value || '';
    today = `${part('year')}-${part('month')}-${part('day')}`;
  } catch {
    return validationError('Workspace time zone is invalid; candidate consent could not be updated.', 503);
  }

  let updated;
  let action;
  let changedFields;

  if (input.action === 'capture') {
    const currentStatus = candidate.consentStatus || 'Not captured';
    if (currentStatus === 'Captured') return validationError('Candidate consent is already captured.', 409);
    if (!['Not captured', 'Withdrawn'].includes(currentStatus)) {
      return validationError('Candidate consent state is invalid; review the record before changing consent.', 409);
    }
    const consentDate = input.consentDate;
    const method = typeof input.method === 'string' ? input.method.trim() : '';
    const purposes = input.purposes;
    const noticeVersion = typeof input.noticeVersion === 'string' ? input.noticeVersion.trim() : '';
    const evidenceReference = typeof input.evidenceReference === 'string' ? input.evidenceReference.trim() : '';

    if (!isValidRetentionDate(consentDate) || consentDate > today) {
      return validationError('Consent date must be a valid calendar date and cannot be in the future.');
    }
    if (!CONSENT_METHODS.includes(method)) return validationError('Choose a valid consent capture method.');
    if (!Array.isArray(purposes) || purposes.length < 1 || purposes.length > CONSENT_PURPOSES.length
      || new Set(purposes).size !== purposes.length
      || purposes.some((purpose) => !CONSENT_PURPOSES.includes(purpose))) {
      return validationError('Select one or more valid consent purposes.');
    }
    if (!noticeVersion || noticeVersion.length > 80) return validationError('Consent notice version is required and must be 80 characters or fewer.');
    if (evidenceReference.length > 120) return validationError('Evidence reference must be 120 characters or fewer.');

    action = 'captured';
    changedFields = [
      'consentStatus', 'consentDate', 'consentMethod', 'consentPurposes',
      'consentNoticeVersion', 'consentEvidenceReference', 'consentCapturedAt',
      'consentCapturedBy', 'consentHistory',
    ];
    const event = {
      id: consentEventId,
      action,
      candidateId: id,
      at,
      actorId: actor.id,
      consentDate,
      method,
      purposes: [...purposes],
      noticeVersion,
      ...(evidenceReference ? { evidenceReference } : {}),
    };
    updated = {
      ...candidate,
      consentStatus: 'Captured',
      consentDate,
      consentMethod: method,
      consentPurposes: [...purposes],
      consentNoticeVersion: noticeVersion,
      consentEvidenceReference: evidenceReference,
      consentCapturedAt: at,
      consentCapturedBy: actor.id,
      consentHistory: [...history, event],
    };
  } else if (input.action === 'withdraw') {
    if (candidate.consentStatus !== 'Captured') {
      return validationError('Only currently captured consent can be withdrawn.', 409);
    }
    const reason = typeof input.reason === 'string' ? input.reason.trim() : '';
    if (reason.length < 10 || reason.length > 500) {
      return validationError('Withdrawal reason must contain 10–500 characters.');
    }
    action = 'withdrawn';
    changedFields = ['consentStatus', 'consentWithdrawnAt', 'consentWithdrawalReason', 'consentWithdrawnBy', 'consentHistory'];
    const event = { id: consentEventId, action, candidateId: id, at, actorId: actor.id, reason };
    updated = {
      ...candidate,
      consentStatus: 'Withdrawn',
      consentWithdrawnAt: at,
      consentWithdrawalReason: reason,
      consentWithdrawnBy: actor.id,
      consentHistory: [...history, event],
    };
  } else {
    return validationError('Consent action must be capture or withdraw.');
  }

  if (input.action === 'withdraw' && Array.isArray(workspace.interviews)
    && workspace.interviews.some((interview) => String(interview?.candidateId ?? '') === id
      && ['Scheduled', 'Awaiting Feedback'].includes(interview.status)
      && interview.history != null && !Array.isArray(interview.history))) {
    return validationError('Interview history is invalid; candidate consent withdrawal must be reviewed before continuing.', 409);
  }

  const auditEvents = [{
    id: makeId(),
    actorId: actor.id,
    actorName: actor.name || 'Workspace member',
    action: action === 'captured' ? 'consent_captured' : 'consent_withdrawn',
    entityType: 'Candidate',
    entityId: id,
    changedFields,
    at,
  }];
  let interviews = workspace.interviews;
  if (input.action === 'withdraw' && Array.isArray(workspace.interviews)) {
    interviews = workspace.interviews.map((interview) => {
      if (String(interview?.candidateId ?? '') !== id || !['Scheduled', 'Awaiting Feedback'].includes(interview.status)) return interview;
      if (interview.history != null && !Array.isArray(interview.history)) {
        throw new Error('Interview history is invalid; candidate consent withdrawal must be reviewed before continuing.');
      }
      const reason = 'Candidate consent withdrawn';
      const historyEvent = { id: makeId(), action: 'cancelled_consent', at, actorId: actor.id, reason };
      auditEvents.push({
        id: makeId(),
        actorId: actor.id,
        actorName: actor.name || 'Workspace member',
        action: 'cancelled_consent',
        entityType: 'Interview',
        entityId: String(interview.id || ''),
        changedFields: ['status', 'outcome', 'followUpDate', 'cancelReason', 'history', 'updatedAt'],
        at,
      });
      return {
        ...interview,
        status: 'Cancelled',
        outcome: '',
        followUpDate: '',
        cancelReason: reason,
        updatedAt: at,
        history: [...(interview.history || []), historyEvent],
      };
    });
  }
  const nextWorkspace = {
    ...workspace,
    candidates: workspace.candidates.map((row) => String(row?.id ?? '') === id ? updated : row),
    ...(Array.isArray(interviews) ? { interviews } : {}),
  };
  return {
    ok: true,
    workspace: nextWorkspace,
    candidate: updated,
    interviews: Array.isArray(interviews) ? interviews : [],
    auditEvents,
    duplicate: false,
  };
}
