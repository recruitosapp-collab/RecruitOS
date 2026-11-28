const ALLOWED_STATUSES = new Set([
  'Active', 'Open', 'In Progress', 'Candidates Submitted', 'Interview',
  'Offer', 'On Hold', 'Filled', 'Closed', 'Cancelled',
]);
const ALLOWED_PRIORITIES = new Set(['High', 'Medium', 'Low']);
const ALLOWED_EVENT_TYPES = new Set(['created', 'updated', 'status_changed']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function text(value, maximum, nullable = false, requireTrim = false) {
  if (value == null && nullable) return null;
  if (typeof value !== 'string' || value.length > maximum || (requireTrim && value !== value.trim())) {
    throw new Error('RecruitOS requirement detail contains invalid text.');
  }
  return value;
}

function timestamp(value, nullable = false) {
  if (value == null && nullable) return null;
  if (typeof value !== 'string' || !value || !Number.isFinite(Date.parse(value))) {
    throw new Error('RecruitOS requirement detail contains an invalid timestamp.');
  }
  return value;
}

function calendarDate(value) {
  if (value == null) return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error('RecruitOS requirement detail contains an invalid due date.');
  }
  const parsed = new Date(value + 'T00:00:00.000Z');
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new Error('RecruitOS requirement detail contains an invalid due date.');
  }
  return value;
}

function integer(value, minimum, maximum, label) {
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) {
    throw new Error('RecruitOS requirement detail contains an invalid ' + label + '.');
  }
  return value;
}

function nullableId(value, maximum = 120) {
  return value == null || value === '' ? null : text(value, maximum, false, true);
}

function normalizeHistory(value) {
  if (!Array.isArray(value) || value.length > 50) {
    throw new Error('RecruitOS requirement detail history is invalid.');
  }
  return value.map((event) => {
    if (!event || typeof event !== 'object' || Array.isArray(event)
      || typeof event.eventId !== 'string' || !UUID.test(event.eventId)
      || !ALLOWED_EVENT_TYPES.has(event.type)
      || typeof event.fromStatus !== 'string' || event.fromStatus.length > 64
      || typeof event.toStatus !== 'string' || event.toStatus.length > 64
      || !Array.isArray(event.changedFields) || event.changedFields.length > 80
      || !event.changedFields.every((field) => typeof field === 'string' && field.length > 0 && field.length <= 64)
    ) {
      throw new Error('RecruitOS requirement detail history contains an invalid event.');
    }
    return {
      eventId: event.eventId,
      type: event.type,
      fromStatus: event.fromStatus,
      toStatus: event.toStatus,
      changedFields: [...new Set(event.changedFields)],
      occurredAt: timestamp(event.occurredAt),
    };
  });
}

/**
 * Validates the service-role detail RPC envelope. A false projection marker is
 * accepted only when it is empty; a complete projection may contain zero or
 * exactly one record because the RPC is keyed by one requirement ID.
 */
export function normalizeRequirementRegistryRecord(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)
    || !Array.isArray(data.rows)
    || !Number.isSafeInteger(data.total) || data.total < 0
    || typeof data.projection_ready !== 'boolean') {
    throw new Error('RecruitOS requirement detail registry returned an invalid response.');
  }

  if (!data.projection_ready) {
    if (data.rows.length !== 0 || data.total !== 0) {
      throw new Error('RecruitOS requirement detail registry returned an inconsistent compatibility marker.');
    }
    return { projectionReady: false, record: null };
  }

  if (data.total === 0 && data.rows.length === 0) {
    return { projectionReady: true, record: null };
  }
  if (data.total !== 1 || data.rows.length !== 1) {
    throw new Error('RecruitOS requirement detail registry returned an invalid record count.');
  }

  const row = data.rows[0];
  if (!row || typeof row !== 'object' || Array.isArray(row)) {
    throw new Error('RecruitOS requirement detail registry returned an invalid record.');
  }

  const id = text(row.id, 120, false, true);
  const titleValue = row.title ?? row.role;
  const title = text(titleValue, 160, false, true);
  if (!id || !title || !ALLOWED_STATUSES.has(row.status) || !ALLOWED_PRIORITIES.has(row.priority)) {
    throw new Error('RecruitOS requirement detail registry returned invalid identity or lifecycle fields.');
  }
  if (!Array.isArray(row.skills) || row.skills.length > 100
    || !row.skills.every((skill) => typeof skill === 'string' && skill.trim().length > 0 && skill === skill.trim() && skill.length <= 80)) {
    throw new Error('RecruitOS requirement detail registry returned invalid skills.');
  }
  if (typeof row.openings !== 'number' || !Number.isSafeInteger(row.openings) || row.openings < 1 || row.openings > 10000
    || typeof row.minExperience !== 'number' || !Number.isFinite(row.minExperience) || row.minExperience < 0 || row.minExperience > 60
    || typeof row.maxExperience !== 'number' || !Number.isFinite(row.maxExperience) || row.maxExperience < 0 || row.maxExperience > 60
    || (row.maxExperience > 0 && row.maxExperience < row.minExperience)
    || typeof row.tatDays !== 'number' || !Number.isSafeInteger(row.tatDays) || row.tatDays < 0 || row.tatDays > 3650) {
    throw new Error('RecruitOS requirement detail registry returned invalid numeric fields.');
  }
  if (typeof row.currency !== 'string' || !/^[A-Z]{3}$/.test(row.currency)) {
    throw new Error('RecruitOS requirement detail registry returned an invalid currency.');
  }
  for (const field of ['salaryMinMinor', 'salaryMaxMinor']) {
    if (typeof row[field] !== 'string' || !/^\d+$/.test(row[field])) {
      throw new Error('RecruitOS requirement detail registry returned an invalid salary amount.');
    }
  }
  const salaryMinMinor = BigInt(row.salaryMinMinor);
  const salaryMaxMinor = BigInt(row.salaryMaxMinor);
  if (salaryMaxMinor > 0n && salaryMaxMinor < salaryMinMinor) {
    throw new Error('RecruitOS requirement detail registry returned an invalid salary range.');
  }

  return {
    projectionReady: true,
    record: {
      id,
      recordCode: text(row.recordCode ?? '', 120, false, true),
      title,
      role: title,
      clientId: text(row.clientId, 120, false, true),
      client: text(row.client ?? '', 200),
      agreementId: nullableId(row.agreementId),
      agreementVersion: row.agreementVersion == null ? null : integer(row.agreementVersion, 1, 100000, 'agreement version'),
      agreementName: text(row.agreementName ?? '', 200),
      status: row.status,
      priority: row.priority,
      location: text(row.location ?? '', 200),
      openings: row.openings,
      skills: row.skills.slice(),
      minExperience: row.minExperience,
      maxExperience: row.maxExperience,
      salaryMinMinor: row.salaryMinMinor,
      salaryMaxMinor: row.salaryMaxMinor,
      currency: row.currency,
      billingTerms: text(row.billingTerms ?? '', 500),
      tatDays: row.tatDays,
      dueDate: calendarDate(row.dueDate),
      description: text(row.description ?? '', 50000),
      recruiterId: nullableId(row.recruiterId),
      accountManagerId: nullableId(row.accountManagerId),
      candidateSubmissionCount: integer(row.candidateSubmissionCount, 0, 10_000_000, 'submission count'),
      interviewCount: integer(row.interviewCount, 0, 10_000_000, 'interview count'),
      history: normalizeHistory(row.history),
      createdAt: timestamp(row.createdAt),
      updatedAt: timestamp(row.updatedAt),
    },
  };
}
