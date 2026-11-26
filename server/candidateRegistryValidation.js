const CANDIDATE_STATUSES = new Set(['Sourced', 'Screening', 'Shortlisted', 'Interview', 'Selected', 'Offered', 'Offer', 'Placed', 'Joined', 'Rejected', 'Withdrawn']);
const OWNERSHIP_STATUSES = new Set(['Not claimed', 'Active', 'Expired', 'Released', 'Disputed']);
const CONSENT_STATUSES = new Set(['Not captured', 'Captured', 'Withdrawn']);
const PROFILE_IGNORED_FIELDS = new Set(['activities', 'submissions', 'consentHistory', 'createdAt', 'createdBy', 'updatedAt', 'updatedBy', 'registryVersion', 'documents', 'resume', 'resumeData', 'fileData', 'content']);

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value) => String(value ?? '').trim();
const normalized = (value) => text(value).toLowerCase();

function profileSnapshot(candidate) {
  const snapshot = {};
  for (const [key, value] of Object.entries(candidate || {})) {
    if (!PROFILE_IGNORED_FIELDS.has(key)) snapshot[key] = value;
  }
  return JSON.stringify(snapshot);
}

function changedFields(previous, next) {
  const keys = new Set([...Object.keys(previous || {}), ...Object.keys(next || {})]);
  return [...keys].filter((key) => !PROFILE_IGNORED_FIELDS.has(key)
    && JSON.stringify(previous?.[key]) !== JSON.stringify(next?.[key])).sort();
}

function normalizedTimestamp(value) {
  const parsed = new Date(value || '');
  return Number.isFinite(parsed.getTime()) ? parsed.toISOString() : '';
}

function normalizedList(value, delimiter = ',') {
  const rows = Array.isArray(value) ? value : typeof value === 'string' ? value.split(delimiter) : [];
  const seen = new Set();
  return rows.map((item) => text(item)).filter((item) => {
    const key = normalized(item);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function validDateOnly(value) {
  const date = text(value);
  if (date.length !== 10 || date[4] !== '-' || date[7] !== '-') return false;
  const parsed = new Date(date + 'T00:00:00.000Z');
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

function uniqueRows(rows, id) {
  return (Array.isArray(rows) ? rows : []).filter((row) => text(row?.id) === text(id));
}

function activeWorkspaceRecord(record) {
  const status = normalized(record?.status);
  return !status || status === 'active';
}

/** Validate only new/changed profiles so unrelated legacy records remain readable until reviewed. */
export function validateCandidateRegistryWorkspace(nextWorkspace, previousWorkspace = null) {
  if (!isRecord(nextWorkspace) || !Array.isArray(nextWorkspace.candidates) || nextWorkspace.candidates.length > 10000) {
    return 'Candidate register must contain at most 10,000 valid records.';
  }
  const previousCandidates = Array.isArray(previousWorkspace?.candidates) ? previousWorkspace.candidates : [];
  const previousById = new Map(previousCandidates.filter((row) => row?.id != null).map((row) => [text(row.id), row]));
  const candidateIds = new Set();
  const candidateCodes = new Set();
  const recruiters = Array.isArray(nextWorkspace.workspaceData?.Recruiters) ? nextWorkspace.workspaceData.Recruiters : [];
  const vendors = Array.isArray(nextWorkspace.workspaceData?.Vendors) ? nextWorkspace.workspaceData.Vendors : [];

  for (const candidate of nextWorkspace.candidates) {
    if (!isRecord(candidate)) return 'Candidate records must be valid objects.';
    const id = text(candidate.id);
    if (!id || id.length > 116 || candidateIds.has(id)) return 'Candidate IDs must be present, at most 116 characters and unique.';
    candidateIds.add(id);
    const previous = previousById.get(id) || null;
    if (previous && previous.recordCode && candidate.recordCode && text(previous.recordCode) !== text(candidate.recordCode)) {
      return 'Candidate record codes are immutable after assignment.';
    }
    const code = text(candidate.recordCode);
    if (code) {
      const key = normalized(code);
      if (key.length > 120 || candidateCodes.has(key)) return 'Candidate record codes must be unique and at most 120 characters.';
      candidateCodes.add(key);
    }
    const comparisonCandidate = previous && previous.recordCode && !candidate.recordCode
      ? { ...candidate, recordCode: previous.recordCode } : candidate;
    const isChanged = !previous || profileSnapshot(previous) !== profileSnapshot(comparisonCandidate);
    if (!isChanged) continue;

    const name = text(candidate.name);
    const role = text(candidate.role);
    if (!name || name.length > 160 || !role || role.length > 160) return 'Candidate name and target role are required and must be at most 160 characters.';
    const email = text(candidate.email);
    const atIndex = email.indexOf('@');
    if (email && (email.length > 254 || atIndex <= 0 || atIndex !== email.lastIndexOf('@')
      || email.includes(' ') || !email.slice(atIndex + 1).includes('.') || email.endsWith('.'))) {
      return 'Candidate email address is invalid.';
    }
    const phone = text(candidate.phone);
    const digits = [...phone].filter((character) => character >= '0' && character <= '9').length;
    if (phone.length > 40 || (phone && (digits < 7 || digits > 20))) {
      return 'Candidate phone must contain 7–20 digits when supplied.';
    }
    if (text(candidate.location).length > 200 || text(candidate.experience).length > 100
      || text(candidate.source || 'Other').length > 80 || text(candidate.currentCompany).length > 160) {
      return 'Candidate location, experience, source or current-company value exceeds its supported length.';
    }
    if (!CANDIDATE_STATUSES.has(text(candidate.status || 'Sourced'))) return 'Choose a valid candidate pipeline status.';
    if (!CONSENT_STATUSES.has(text(candidate.consentStatus || 'Not captured'))) return 'Choose a valid candidate consent status.';

    const skills = Array.isArray(candidate.skills) ? candidate.skills
      : typeof candidate.skills === 'string' ? candidate.skills.split(',').map((value) => value.trim()).filter(Boolean) : [];
    if (skills.length > 100 || skills.some((skill) => !text(skill) || text(skill).length > 80)) {
      return 'Candidate skills must contain at most 100 non-empty values of 80 characters or fewer.';
    }
    for (const field of ['workHistory', 'education']) {
      const rows = Array.isArray(candidate[field]) ? candidate[field]
        : typeof candidate[field] === 'string' ? candidate[field].split('\n').filter(Boolean) : [];
      if (rows.length > 100 || rows.some((item) => !text(item) || text(item).length > 1000)) {
        return 'Candidate work and education history must contain at most 100 entries of 1,000 characters or fewer.';
      }
    }

    const recruiterId = text(candidate.recruiterId);
    if (recruiterId) {
      const matches = uniqueRows(recruiters, recruiterId);
      if (matches.length !== 1) return 'The assigned recruiter must resolve uniquely inside this workspace.';
      if ((!previous || text(previous.recruiterId) !== recruiterId) && !activeWorkspaceRecord(matches[0])) {
        return 'A new candidate recruiter assignment must reference an active workspace recruiter.';
      }
    }
    const vendorId = text(candidate.vendorId);
    if (vendorId) {
      const matches = uniqueRows(vendors, vendorId);
      if (matches.length !== 1) return 'The candidate source vendor must resolve uniquely inside this workspace.';
      if ((!previous || text(previous.vendorId) !== vendorId) && !activeWorkspaceRecord(matches[0])) {
        return 'A new candidate source assignment must reference an active workspace vendor.';
      }
    } else if ((!previous || normalized(previous.source) !== normalized(candidate.source))
      && normalized(candidate.source).startsWith('vendor')) {
      return 'A vendor-sourced candidate must reference a workspace vendor.';
    }

    const ownershipStatus = text(candidate.ownershipStatus || 'Not claimed');
    if (!OWNERSHIP_STATUSES.has(ownershipStatus)) return 'Choose a valid candidate ownership status.';
    const ownershipVendorId = text(candidate.ownershipVendorId);
    const ownershipStart = text(candidate.ownershipStartDate);
    const ownershipEnd = text(candidate.ownershipValidUntil);
    if (ownershipVendorId && uniqueRows(vendors, ownershipVendorId).length !== 1) {
      return 'The ownership vendor must resolve uniquely inside this workspace.';
    }
    if (ownershipStatus === 'Active') {
      if (!ownershipVendorId || !validDateOnly(ownershipStart) || !validDateOnly(ownershipEnd) || ownershipEnd < ownershipStart) {
        return 'Active candidate ownership requires a workspace vendor and valid chronological start/expiry dates.';
      }
      const owner = uniqueRows(vendors, ownershipVendorId)[0];
      if ((!previous || text(previous.ownershipVendorId) !== ownershipVendorId) && !activeWorkspaceRecord(owner)) {
        return 'A new candidate ownership claim must reference an active workspace vendor.';
      }
    } else if ((ownershipStart && !validDateOnly(ownershipStart)) || (ownershipEnd && !validDateOnly(ownershipEnd))) {
      return 'Candidate ownership dates must be valid calendar dates.';
    }
  }

  for (const previous of previousCandidates) {
    if (previous?.id != null && !candidateIds.has(text(previous.id))) {
      return 'Candidate records cannot be deleted from the ATS register; preserve the profile and use its lifecycle status.';
    }
  }
  return '';
}

/** Replace browser-authored candidate activity/audit metadata with server-owned attribution. */
export function applyCandidateRegistryAudit(nextWorkspace, previousWorkspace, actor, {
  at = new Date().toISOString(),
  createId = () => globalThis.crypto.randomUUID(),
} = {}) {
  if (!isRecord(nextWorkspace) || !Array.isArray(nextWorkspace.candidates)) return nextWorkspace;
  const actorId = text(actor?.id);
  const actorName = text(actor?.name || actor?.email || 'Workspace user').slice(0, 120);
  const instant = new Date(at);
  if (!actorId || !Number.isFinite(instant.getTime())) return nextWorkspace;
  const occurredAt = instant.toISOString();
  const previousRows = Array.isArray(previousWorkspace?.candidates) ? previousWorkspace.candidates : [];
  const previousById = new Map(previousRows.filter((row) => row?.id != null).map((row) => [text(row.id), row]));

  const candidates = nextWorkspace.candidates.map((candidate) => {
    if (!isRecord(candidate)) return candidate;
    const id = text(candidate.id);
    const previous = previousById.get(id) || null;
    const comparisonCandidate = previous && previous.recordCode && !candidate.recordCode
      ? { ...candidate, recordCode: previous.recordCode } : candidate;
    const fields = changedFields(previous, comparisonCandidate);
    const isNew = !previous;
    const changed = isNew || fields.length > 0;
    const recordCode = text(previous?.recordCode || candidate.recordCode || ('CND-' + id)).slice(0, 120);
    const parsedCreatedAt = normalizedTimestamp(previous?.createdAt);
    const createdAt = parsedCreatedAt && Date.parse(parsedCreatedAt) <= Date.parse(occurredAt) ? parsedCreatedAt : occurredAt;
    const hasRegistryAttribution = previous?.registryVersion === 1;
    const createdBy = isNew ? actorId : hasRegistryAttribution ? (previous.createdBy || 'legacy-import') : 'legacy-import';
    const parsedUpdatedAt = normalizedTimestamp(previous?.updatedAt);
    const safeUpdatedAt = parsedUpdatedAt && Date.parse(parsedUpdatedAt) >= Date.parse(createdAt)
      && Date.parse(parsedUpdatedAt) <= Date.parse(occurredAt) ? parsedUpdatedAt : occurredAt;
    const updatedAt = changed ? occurredAt : safeUpdatedAt;
    const updatedBy = changed ? actorId : hasRegistryAttribution ? (previous.updatedBy || 'legacy-import') : 'legacy-import';
    const priorActivities = Array.isArray(previous?.activities) ? previous.activities : [];
    const activities = changed ? [{
      id: 'ACT-' + text(createId()),
      action: isNew ? 'Candidate profile created'
        : fields.some((field) => ['consentStatus', 'consentDate', 'consentWithdrawnAt'].includes(field)) ? 'Candidate consent updated'
          : fields.some((field) => field.startsWith('ownership')) ? 'Candidate ownership updated'
            : fields.includes('recruiterId') ? 'Candidate recruiter assignment updated'
              : 'Candidate profile updated',
      details: fields.join(', ').slice(0, 500),
      at: occurredAt,
      by: actorName,
      actorId,
    }, ...priorActivities] : priorActivities;
    return {
      ...candidate,
      recordCode,
      status: text(candidate.status || 'Sourced'),
      source: text(candidate.source || 'Other'),
      email: text(candidate.email).toLowerCase(),
      phone: text(candidate.phone),
      skills: normalizedList(candidate.skills),
      workHistory: normalizedList(candidate.workHistory, '\n'),
      education: normalizedList(candidate.education, '\n'),
      consentStatus: text(candidate.consentStatus || 'Not captured'),
      ownershipStatus: text(candidate.ownershipStatus || 'Not claimed'),
      createdAt,
      createdBy,
      updatedAt,
      updatedBy,
      registryVersion: 1,
      activities,
    };
  });
  return { ...nextWorkspace, candidates };
}
