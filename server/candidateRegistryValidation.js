const ALLOWED_STATUSES = new Set(['Sourced', 'Screening', 'Interview', 'Offered', 'Placed', 'Rejected']);
const ALLOWED_CONSENT = new Set(['Not captured', 'Captured', 'Withdrawn']);
const PROFILE_FIELDS = [
  'recordCode', 'name', 'role', 'email', 'phone', 'location', 'experience', 'skills',
  'status', 'source', 'recruiterId', 'recruiter', 'vendorId', 'vendorName',
  'workHistory', 'education', 'consentStatus', 'consentDate', 'retentionUntil',
];
const fail = (error, status = 400) => ({ ok: false, error, status });
const idOf = (value) => String(value ?? '').trim();
const text = (value, max = 500) => String(value ?? '').trim().slice(0, max);
const normalize = (value) => String(value ?? '').trim().toLowerCase();
const hasOwn = (value, key) => Object.prototype.hasOwnProperty.call(value || {}, key);

function validDateOnly(value) {
  const date = String(value || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(date + 'T00:00:00.000Z');
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

function normalizedEmail(value) {
  const email = normalize(value);
  if (!email) return '';
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}

function normalizedPhone(value) {
  const raw = text(value, 80);
  if (!raw) return '';
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) return null;
  return digits;
}

function normalizeList(value, label, maxItems = 50, maxLength = 2000) {
  const source = Array.isArray(value) ? value : (typeof value === 'string' && value.trim() ? value.split(',') : []);
  if (source.length > maxItems) return { error: label + ' cannot contain more than ' + maxItems + ' entries.' };
  const rows = [];
  const seen = new Set();
  for (const item of source) {
    const entry = text(item, maxLength);
    if (!entry) continue;
    const key = normalize(entry);
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push(entry);
  }
  return { rows };
}

function profileValue(candidate, key) {
  if (key === 'skills' || key === 'workHistory' || key === 'education') {
    const value = candidate?.[key];
    const rows = Array.isArray(value) ? value : (typeof value === 'string' && value.trim() ? value.split(',') : []);
    return rows.map((item) => text(item, 2000)).filter(Boolean).map(normalize);
  }
  if (key === 'email') return normalize(candidate?.email);
  if (key === 'phone') return text(candidate?.phone, 80);
  if (key === 'recruiterId' || key === 'vendorId') return idOf(candidate?.[key]);
  return candidate?.[key] ?? '';
}

function changedFields(before, after) {
  return PROFILE_FIELDS.filter((key) => JSON.stringify(profileValue(before, key)) !== JSON.stringify(profileValue(after, key)));
}

function nextCandidateCode(rows) {
  let maximum = 0;
  for (const row of rows) {
    const match = String(row?.recordCode || '').match(/^CND-(\d+)$/i);
    if (match) maximum = Math.max(maximum, Number(match[1]) || 0);
  }
  return 'CND-' + String(maximum + 1).padStart(5, '0');
}

function resolveLinkedRecord(rows, id, name, label, allowInactive = false) {
  const wantedId = idOf(id);
  const wantedName = normalize(name);
  if (!wantedId && !wantedName) return { id: null, name: '' };
  const matches = Array.isArray(rows) ? rows.filter((row) => wantedId
    ? idOf(row?.id) === wantedId
    : normalize(row?.name) === wantedName) : [];
  if (matches.length !== 1) return { error: 'The assigned ' + label + ' must resolve uniquely inside this workspace.' };
  const match = matches[0];
  if (!allowInactive && normalize(match.status) !== 'active') return { error: 'The assigned ' + label + ' must be active.' };
  return { id: idOf(match.id), name: text(match.name, 120) };
}

function profileSnapshot(candidate) {
  const snapshot = {};
  for (const key of PROFILE_FIELDS) {
    snapshot[key] = candidate?.[key] ?? (key === 'skills' || key === 'workHistory' || key === 'education' ? [] : '');
  }
  snapshot.skills = normalizeList(candidate?.skills, 'Skills', 50, 80).rows || [];
  snapshot.workHistory = normalizeList(candidate?.workHistory, 'Work history').rows || [];
  snapshot.education = normalizeList(candidate?.education, 'Education').rows || [];
  return snapshot;
}

function candidateProjection(candidate, needsReview = false) {
  const email = text(candidate.email, 254);
  const emailNormalized = normalizedEmail(email);
  const phone = text(candidate.phone, 80);
  const phoneNormalized = normalizedPhone(phone);
  return {
    candidateRecordId: idOf(candidate.id),
    recordCode: text(candidate.recordCode, 64) || null,
    fullName: text(candidate.name, 160) || null,
    roleTitle: text(candidate.role, 160) || null,
    email: email || null,
    emailNormalized: typeof emailNormalized === 'string' && emailNormalized ? emailNormalized : null,
    phone: phone || null,
    phoneNormalized: typeof phoneNormalized === 'string' && phoneNormalized ? phoneNormalized : null,
    location: text(candidate.location, 160) || null,
    experienceText: text(candidate.experience, 80) || null,
    source: text(candidate.source || 'Direct', 80),
    status: text(candidate.status || 'Sourced', 40),
    recruiterId: idOf(candidate.recruiterId) || null,
    recruiterName: text(candidate.recruiter, 120) || null,
    vendorId: idOf(candidate.vendorId) || null,
    vendorName: text(candidate.vendorName, 120) || null,
    consentStatus: text(candidate.consentStatus || 'Not captured', 24),
    consentDate: validDateOnly(candidate.consentDate) ? candidate.consentDate : null,
    consentWithdrawnAt: candidate.consentWithdrawnAt || null,
    retentionUntil: validDateOnly(candidate.retentionUntil) ? candidate.retentionUntil : null,
    profileSnapshot: profileSnapshot(candidate),
    needsReview: needsReview || emailNormalized === null || phoneNormalized === null,
    createdAt: candidate.createdAt || null,
    createdBy: idOf(candidate.createdBy) || null,
    updatedAt: candidate.updatedAt || null,
    updatedBy: idOf(candidate.updatedBy) || null,
  };
}

/**
 * Validates and server-stamps candidate profile writes. Candidate profile, skill,
 * employment and education rows are projected together; submission history is
 * deliberately left to candidateSubmissionLifecycle.js.
 */
export function applyCandidateRegistryLifecycle(nextWorkspace, previousWorkspace, actor, options = {}) {
  if (!nextWorkspace || typeof nextWorkspace !== 'object' || Array.isArray(nextWorkspace)
    || !Array.isArray(nextWorkspace.candidates)) {
    return fail('Candidate registry workspace data is invalid.');
  }
  const actorId = idOf(actor?.id);
  const actorName = text(actor?.name || actor?.email || 'Workspace user', 120);
  if (!actorId || !actorName) return fail('A signed-in workspace actor is required to change candidate profiles.', 403);
  const instant = new Date(options.at || Date.now());
  if (!Number.isFinite(instant.getTime())) return fail('Candidate registry timestamp is invalid.');
  const at = instant.toISOString();
  const idFactory = typeof options.idFactory === 'function' ? options.idFactory : () => globalThis.crypto.randomUUID();
  const previousCandidates = Array.isArray(previousWorkspace?.candidates) ? previousWorkspace.candidates : [];
  const previousById = new Map(previousCandidates.filter((row) => row?.id != null).map((row) => [idOf(row.id), row]));
  const nextIds = new Set();
  const candidateEvents = [];
  const outputCandidates = [];
  const changed = new Set();
  const recruiters = Array.isArray(nextWorkspace.workspaceData?.Recruiters) ? nextWorkspace.workspaceData.Recruiters : [];
  const vendors = Array.isArray(nextWorkspace.workspaceData?.Vendors) ? nextWorkspace.workspaceData.Vendors : [];

  for (const source of nextWorkspace.candidates) {
    if (!source || typeof source !== 'object' || Array.isArray(source)) return fail('Candidate records must be valid objects.');
    const candidateId = idOf(source.id);
    if (!candidateId || candidateId.length > 128 || nextIds.has(candidateId)) return fail('Candidate IDs must be present, bounded and unique.');
    nextIds.add(candidateId);
    const previous = previousById.get(candidateId) || null;
    const fields = previous ? changedFields(previous, source) : PROFILE_FIELDS.filter((key) => hasOwn(source, key));
    const needsGeneratedRecordCode = !text(source.recordCode || previous?.recordCode || '', 64);
    const recordCode = text(source.recordCode || previous?.recordCode || '', 64)
      || (needsGeneratedRecordCode ? nextCandidateCode([...previousCandidates, ...outputCandidates]) : '');
    if (needsGeneratedRecordCode && recordCode && !fields.includes('recordCode')) fields.push('recordCode');
    const isChanged = !previous || fields.length > 0;
    if (previous && previous.recordCode && recordCode !== previous.recordCode) return fail('Candidate record codes are immutable after creation.');
    if ((!previous || !previous.recordCode) && recordCode && !/^CND-[A-Z0-9-]{1,32}$/i.test(recordCode)) {
      return fail('Candidate record code must use the CND- prefix and contain only letters, numbers or hyphens.');
    }

    const candidate = { ...(previous || {}), ...source, id: candidateId, recordCode: recordCode || null };
    if (isChanged) {
      candidate.name = text(candidate.name, 160);
      if (!candidate.name) return fail('Candidate name is required.');
      candidate.role = text(candidate.role, 160);
      candidate.location = text(candidate.location, 160);
      candidate.experience = text(candidate.experience, 80);
      candidate.source = text(candidate.source || previous?.source || 'Direct', 80);
      candidate.status = text(candidate.status || previous?.status || 'Sourced', 40);
      if (!ALLOWED_STATUSES.has(candidate.status) && (!previous || candidate.status !== previous.status)) return fail('Candidate status is invalid.');
      const email = normalizedEmail(candidate.email);
      if (email === null && (!previous || normalize(candidate.email) !== normalize(previous.email))) return fail('Candidate email address is invalid.');
      candidate.email = text(candidate.email, 254);
      const phone = normalizedPhone(candidate.phone);
      if (phone === null && (!previous || text(candidate.phone, 80) !== text(previous.phone, 80))) {
        return fail('Candidate phone number must contain 7-15 digits.');
      }
      candidate.phone = text(candidate.phone, 80);
      const skills = normalizeList(candidate.skills, 'Skills', 50, 80);
      if (skills.error) return fail(skills.error);
      const workHistory = normalizeList(candidate.workHistory, 'Work history');
      if (workHistory.error) return fail(workHistory.error);
      const education = normalizeList(candidate.education, 'Education');
      if (education.error) return fail(education.error);
      candidate.skills = skills.rows;
      candidate.workHistory = workHistory.rows;
      candidate.education = education.rows;
      candidate.consentStatus = text(candidate.consentStatus || previous?.consentStatus || 'Not captured', 24);
      if (!ALLOWED_CONSENT.has(candidate.consentStatus)) return fail('Candidate consent status is invalid.');
      if (candidate.consentDate && !validDateOnly(candidate.consentDate)) return fail('Candidate consent date is invalid.');
      const previousConsentStatus = text(previous?.consentStatus || 'Not captured', 24);
      const previousConsentDate = text(previous?.consentDate || '', 10);
      const consentDateChanged = text(candidate.consentDate || '', 10) !== previousConsentDate;
      const consentStatusChanged = candidate.consentStatus !== previousConsentStatus;
      const isConsentWithdrawal = Boolean(previous && consentStatusChanged
        && candidate.consentStatus === 'Withdrawn' && previousConsentStatus !== 'Withdrawn');
      if (previous && (consentDateChanged || (consentStatusChanged && !isConsentWithdrawal))) {
        return fail('Captured consent evidence cannot be edited in the profile form; only a one-way withdrawal can be recorded here.', 409);
      }
      if (previousConsentStatus === 'Withdrawn' && candidate.consentStatus !== 'Withdrawn') {
        return fail('Withdrawn candidate consent cannot be re-enabled without new server-verified evidence.', 409);
      }
      if (!previous && (candidate.consentStatus !== 'Not captured' || candidate.consentDate)) {
        return fail('New candidate profiles cannot self-assert captured consent; use the server-mediated consent evidence workflow.', 409);
      }
      if (candidate.retentionUntil && !validDateOnly(candidate.retentionUntil)) return fail('Candidate retention date is invalid.');
      if (previous && (previous.submissions || []).length) {
        for (const key of ['source', 'vendorId', 'vendorName']) {
          if (JSON.stringify(profileValue(previous, key)) !== JSON.stringify(profileValue(candidate, key))) {
            return fail('Candidate source and vendor attribution cannot change after a requirement submission.');
          }
        }
      }
      const recruiter = resolveLinkedRecord(recruiters, candidate.recruiterId, candidate.recruiter, 'recruiter',
        Boolean(previous && idOf(previous.recruiterId) === idOf(candidate.recruiterId)
          && normalize(previous.recruiter) === normalize(candidate.recruiter)
          && (idOf(candidate.recruiterId) || normalize(candidate.recruiter))));
      if (recruiter.error) return fail(recruiter.error);
      candidate.recruiterId = recruiter.id;
      candidate.recruiter = recruiter.name;
      const vendor = resolveLinkedRecord(vendors, candidate.vendorId, candidate.vendorName, 'vendor',
        Boolean(previous && idOf(previous.vendorId) === idOf(candidate.vendorId)
          && normalize(previous.vendorName) === normalize(candidate.vendorName)
          && (idOf(candidate.vendorId) || normalize(candidate.vendorName))));
      if (vendor.error) return fail(vendor.error);
      candidate.vendorId = vendor.id;
      candidate.vendorName = vendor.name;
      if (candidate.source === 'Vendor' && !candidate.vendorId) return fail('Vendor-sourced candidates must be linked to an active vendor.');
      if (candidate.consentStatus === 'Withdrawn') {
        candidate.consentWithdrawnAt = previous?.consentStatus === 'Withdrawn' && previous?.consentWithdrawnAt
          ? previous.consentWithdrawnAt : at;
      } else {
        candidate.consentWithdrawnAt = '';
      }
      const eventId = idOf(idFactory());
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(eventId)) {
        return fail('Candidate event ID generator returned an invalid UUID.');
      }
      const action = previous ? 'updated' : 'created';
      const changedKeys = previous ? [...new Set([...fields, ...(!previous.recordCode ? ['recordCode'] : [])])] : [...new Set([
        ...PROFILE_FIELDS.filter((key) => {
          const value = candidate[key];
          return value != null && value !== '' && !(Array.isArray(value) && value.length === 0);
        }),
        'recordCode',
      ])];
      const activity = {
        id: 'ACT-' + eventId,
        action: previous && candidate.consentStatus === 'Withdrawn' && previousConsentStatus !== 'Withdrawn'
          ? 'Candidate withdrew consent'
          : previous ? 'Candidate profile updated' : 'Candidate profile created',
        details: changedKeys.join(', '),
        at,
        actorId,
        actorName,
      };
      candidate.activities = [activity, ...(Array.isArray(previous?.activities) ? previous.activities : [])];
      candidate.createdAt = previous?.createdAt || at;
      candidate.createdBy = previous?.createdBy || actorId;
      candidate.updatedAt = at;
      candidate.updatedBy = actorId;
      candidateEvents.push({ id: eventId, candidateId, action, changedFields: changedKeys, actorId, actorName, at });
      changed.add(candidateId);
    } else {
      candidate.activities = Array.isArray(previous?.activities) ? previous.activities : [];
      candidate.createdAt = previous?.createdAt;
      candidate.createdBy = previous?.createdBy;
      candidate.updatedAt = previous?.updatedAt;
      candidate.updatedBy = previous?.updatedBy;
      candidate.consentWithdrawnAt = previous?.consentWithdrawnAt || '';
    }
    outputCandidates.push(candidate);
  }

  const removed = previousCandidates.filter((row) => !nextIds.has(idOf(row?.id)));
  if (removed.length) return fail('Candidates cannot be deleted or re-keyed; preserve profile and submission history.');

  const recordCodes = new Map();
  const emails = new Map();
  for (const candidate of outputCandidates) {
    const code = normalize(candidate.recordCode);
    if (code) recordCodes.set(code, [...(recordCodes.get(code) || []), candidate]);
    const email = normalizedEmail(candidate.email);
    if (email) emails.set(email, [...(emails.get(email) || []), candidate]);
  }
  for (const [code, matches] of recordCodes) {
    if (matches.length > 1 && matches.some((candidate) => changed.has(idOf(candidate.id)) && !previousById.get(idOf(candidate.id))?.recordCode)) {
      return fail('Candidate record code ' + code + ' is already used in this workspace.', 409);
    }
  }
  for (const [email, matches] of emails) {
    if (matches.length > 1 && matches.some((candidate) => {
      if (!changed.has(idOf(candidate.id))) return false;
      const previous = previousById.get(idOf(candidate.id));
      return !previous || normalizedEmail(previous.email) !== email;
    })) {
      return fail('Candidate email ' + email + ' is already used in this workspace.', 409);
    }
  }

  const candidateRows = [];
  const candidateSkills = [];
  const candidateEmployments = [];
  const candidateEducation = [];
  for (const candidate of outputCandidates) {
    const email = normalizedEmail(candidate.email);
    const phone = normalizedPhone(candidate.phone);
    const duplicateEmail = email && emails.get(email)?.length > 1;
    const duplicateCode = normalize(candidate.recordCode) && recordCodes.get(normalize(candidate.recordCode))?.length > 1;
    const needsReview = (!text(candidate.name, 160) || !text(candidate.recordCode, 64)
      || email === null || phone === null || duplicateEmail || duplicateCode
      || (candidate.consentStatus === 'Captured' && !validDateOnly(candidate.consentDate))
      || (candidate.consentDate && !validDateOnly(candidate.consentDate))
      || (candidate.recruiterId && !recruiters.some((row) => idOf(row.id) === idOf(candidate.recruiterId)))
      || (candidate.vendorId && !vendors.some((row) => idOf(row.id) === idOf(candidate.vendorId))));
    const projection = candidateProjection(candidate, needsReview);
    if (email === null || duplicateEmail) projection.emailNormalized = null;
    if (phone === null) projection.phoneNormalized = null;
    if (duplicateCode) projection.recordCode = null;
    candidateRows.push(projection);
    normalizeList(candidate.skills, 'Skills', 50, 80).rows?.forEach((skill, position) => {
      candidateSkills.push({ candidateRecordId: idOf(candidate.id), skillKey: normalize(skill), skillLabel: skill, position });
    });
    normalizeList(candidate.workHistory, 'Work history').rows?.forEach((details, position) => {
      candidateEmployments.push({ candidateRecordId: idOf(candidate.id), position, details });
    });
    normalizeList(candidate.education, 'Education').rows?.forEach((details, position) => {
      candidateEducation.push({ candidateRecordId: idOf(candidate.id), position, details });
    });
  }

  return {
    ok: true,
    workspace: { ...nextWorkspace, candidates: outputCandidates },
    candidateRows,
    candidateSkills,
    candidateEmployments,
    candidateEducation,
    candidateEvents,
    changedCandidateIds: [...changed],
  };
}
