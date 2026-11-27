const ALLOWED_STATUSES = new Set(['Scheduled', 'Awaiting Feedback', 'Completed', 'Cancelled']);
const ALLOWED_OUTCOMES = new Set(['Positive', 'Hold', 'Negative', 'Reschedule']);
const ALLOWED_TYPES = new Set(['Video', 'Phone', 'In-person']);
const MAX_QUERY_LENGTH = 120;
const MAX_ID_LENGTH = 128;
const MAX_INTERVIEWER_LENGTH = 120;
const MAX_PAGE_SIZE = 50;
const MAX_OFFSET = 500_000;

const idOf = (value) => String(value ?? '').trim();
const normalized = (value) => String(value ?? '').trim().toLowerCase();

function integerParam(value, fallback, minimum, maximum, label) {
  if (value == null || value === '') return { value: fallback };
  if (!/^[0-9]+$/.test(String(value))) return { error: label + ' must be a whole number.' };
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < minimum || parsed > maximum) {
    return { error: label + ' is outside the allowed range.' };
  }
  return { value: parsed };
}

function dateParam(value, label) {
  const text = String(value ?? '').trim();
  if (!text) return { value: null };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return { error: label + ' must use YYYY-MM-DD.' };
  const parsed = new Date(text + 'T00:00:00.000Z');
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== text) {
    return { error: label + ' is not a valid calendar date.' };
  }
  return { value: text };
}

/** Parses bounded interview filters shared by the Node and tenant Worker APIs. */
export function parseInterviewListQuery(searchParams) {
  const query = String(searchParams?.get?.('q') ?? '').trim();
  if (query.length > MAX_QUERY_LENGTH) return { ok: false, error: 'Interview search text cannot exceed 120 characters.' };

  const rawStatus = String(searchParams?.get?.('status') ?? '').trim();
  const status = !rawStatus || rawStatus === 'All'
    ? null
    : [...ALLOWED_STATUSES].find((item) => item.toLowerCase() === rawStatus.toLowerCase());
  if (rawStatus && rawStatus !== 'All' && !status) return { ok: false, error: 'Interview status filter is invalid.' };

  const rawOutcome = String(searchParams?.get?.('outcome') ?? '').trim();
  const outcome = !rawOutcome || rawOutcome === 'All'
    ? null
    : [...ALLOWED_OUTCOMES].find((item) => item.toLowerCase() === rawOutcome.toLowerCase());
  if (rawOutcome && rawOutcome !== 'All' && !outcome) return { ok: false, error: 'Interview outcome filter is invalid.' };

  const rawType = String(searchParams?.get?.('type') ?? '').trim();
  const type = !rawType || rawType === 'All'
    ? null
    : [...ALLOWED_TYPES].find((item) => item.toLowerCase() === rawType.toLowerCase());
  if (rawType && rawType !== 'All' && !type) return { ok: false, error: 'Interview type filter is invalid.' };

  const pageResult = integerParam(searchParams?.get?.('page'), 1, 1, 10_000, 'Page');
  if (pageResult.error) return { ok: false, error: pageResult.error };
  const pageSizeResult = integerParam(searchParams?.get?.('pageSize'), 25, 1, MAX_PAGE_SIZE, 'Page size');
  if (pageSizeResult.error) return { ok: false, error: pageSizeResult.error };

  const candidateId = idOf(searchParams?.get?.('candidateId'));
  const requirementId = idOf(searchParams?.get?.('requirementId'));
  const interviewer = String(searchParams?.get?.('interviewer') ?? '').trim();
  if (candidateId.length > MAX_ID_LENGTH || requirementId.length > MAX_ID_LENGTH || interviewer.length > MAX_INTERVIEWER_LENGTH) {
    return { ok: false, error: 'Interview relationship or interviewer filter is invalid.' };
  }

  const dateFrom = dateParam(searchParams?.get?.('dateFrom'), 'Interview date-from');
  if (dateFrom.error) return { ok: false, error: dateFrom.error };
  const dateTo = dateParam(searchParams?.get?.('dateTo'), 'Interview date-to');
  if (dateTo.error) return { ok: false, error: dateTo.error };
  if (dateFrom.value && dateTo.value && dateFrom.value > dateTo.value) {
    return { ok: false, error: 'Interview date-from cannot be later than date-to.' };
  }

  const offset = (pageResult.value - 1) * pageSizeResult.value;
  if (!Number.isSafeInteger(offset) || offset > MAX_OFFSET) return { ok: false, error: 'Interview page is outside the allowed range.' };

  return {
    ok: true,
    value: {
      query,
      status,
      outcome,
      type,
      candidateId: candidateId || null,
      requirementId: requirementId || null,
      interviewer: interviewer || null,
      dateFrom: dateFrom.value,
      dateTo: dateTo.value,
      page: pageResult.value,
      pageSize: pageSizeResult.value,
      offset,
    },
  };
}

function interviewSearchText(interview) {
  return [
    interview?.id, interview?.recordCode, interview?.candidate, interview?.candidateCode,
    interview?.client, interview?.role, interview?.round, interview?.interviewer, interview?.feedback,
  ].map(normalized).join('\n');
}

function historyRows(value) {
  if (!Array.isArray(value)) return [];
  return value.slice(-20).map((event) => ({
    id: idOf(event?.id ?? event?.event_id),
    action: String(event?.action || ''),
    changes: Array.isArray(event?.changes ?? event?.changed_fields) ? (event.changes ?? event.changed_fields) : [],
    from: event?.from ?? event?.from_snapshot ?? {},
    to: event?.to ?? event?.to_snapshot ?? {},
    actorId: idOf(event?.actorId ?? event?.actor_id),
    actorName: String(event?.actorName ?? event?.actor_name ?? ''),
    at: event?.at ?? event?.occurred_at ?? null,
    reason: String(event?.reason || ''),
  }));
}

function interviewListRow(interview) {
  return {
    id: idOf(interview?.id ?? interview?.interview_id),
    recordCode: String(interview?.recordCode ?? interview?.record_code ?? ''),
    candidateId: idOf(interview?.candidateId ?? interview?.candidate_record_id),
    candidate: String(interview?.candidate ?? interview?.candidate_name ?? ''),
    candidateCode: String(interview?.candidateCode ?? interview?.candidate_code ?? ''),
    requirementId: idOf(interview?.requirementId ?? interview?.requirement_record_id) || null,
    clientId: idOf(interview?.clientId ?? interview?.client_record_id) || null,
    client: String(interview?.client ?? interview?.client_name ?? ''),
    role: String(interview?.role || ''),
    round: String(interview?.round || ''),
    date: String(interview?.date ?? interview?.local_date ?? ''),
    time: String(interview?.time ?? interview?.local_time ?? '').slice(0, 5),
    timeZone: String(interview?.timeZone ?? interview?.time_zone ?? ''),
    durationMinutes: Number(interview?.durationMinutes ?? interview?.duration_minutes ?? 0),
    startAtUtc: interview?.startAtUtc ?? interview?.start_at_utc ?? null,
    endAtUtc: interview?.endAtUtc ?? interview?.end_at_utc ?? null,
    type: String(interview?.type ?? interview?.interview_type ?? ''),
    interviewer: String(interview?.interviewer || ''),
    meetingLink: String(interview?.meetingLink ?? interview?.meeting_link ?? ''),
    status: String(interview?.status || ''),
    outcome: String(interview?.outcome || ''),
    feedback: String(interview?.feedback || ''),
    followUpDate: interview?.followUpDate ?? interview?.follow_up_date ?? null,
    cancelReason: String(interview?.cancelReason ?? interview?.cancel_reason ?? ''),
    createdAt: interview?.createdAt ?? interview?.created_at ?? null,
    createdBy: idOf(interview?.createdBy ?? interview?.created_by),
    updatedAt: interview?.updatedAt ?? interview?.updated_at ?? null,
    updatedBy: idOf(interview?.updatedBy ?? interview?.updated_by),
    history: historyRows(interview?.history),
  };
}

/** Local JSON compatibility reader with the same bounded page contract as the relational RPC. */
export function listInterviewsFromWorkspace(workspace, query) {
  const source = workspace?.interviews == null ? [] : workspace.interviews;
  if (!Array.isArray(source)) throw new Error('Interview compatibility register is invalid.');
  const seen = new Set();
  for (const interview of source) {
    const id = idOf(interview?.id);
    if (!id || seen.has(id)) {
      throw new Error('Interview compatibility register contains a missing or duplicate ID; reconcile legacy records before paging.');
    }
    seen.add(id);
  }

  const needle = normalized(query?.query);
  const status = normalized(query?.status);
  const outcome = normalized(query?.outcome);
  const type = normalized(query?.type);
  const interviewer = normalized(query?.interviewer);
  const filtered = source.filter((interview) => {
    if (status && normalized(interview?.status) !== status) return false;
    if (outcome && normalized(interview?.outcome) !== outcome) return false;
    if (type && normalized(interview?.type) !== type) return false;
    if (query?.candidateId && idOf(interview?.candidateId) !== query.candidateId) return false;
    if (query?.requirementId && idOf(interview?.requirementId) !== query.requirementId) return false;
    if (interviewer && normalized(interview?.interviewer) !== interviewer) return false;
    const date = String(interview?.date || '');
    if (query?.dateFrom && (!date || date < query.dateFrom)) return false;
    if (query?.dateTo && (!date || date > query.dateTo)) return false;
    return !needle || interviewSearchText(interview).includes(needle);
  }).sort((left, right) => {
    const leftKey = String(left?.date || '') + 'T' + String(left?.time || '');
    const rightKey = String(right?.date || '') + 'T' + String(right?.time || '');
    const order = rightKey.localeCompare(leftKey);
    return order || idOf(left?.id).localeCompare(idOf(right?.id));
  });

  return {
    rows: filtered.slice(query.offset, query.offset + query.pageSize).map(interviewListRow),
    total: filtered.length,
    page: query.page,
    pageSize: query.pageSize,
    projectionReady: false,
    source: 'workspace_compatibility',
  };
}

/** Validates the service-role RPC envelope before interview rows reach a caller. */
export function normalizeInterviewRegistryPage(data, query) {
  if (!data || typeof data !== 'object' || Array.isArray(data)
    || !Array.isArray(data.rows)
    || !Number.isSafeInteger(data.total) || data.total < 0
    || typeof data.projection_ready !== 'boolean') {
    throw new Error('RecruitOS interview registry returned an invalid page.');
  }
  if (!data.projection_ready) {
    if (data.rows.length !== 0 || data.total !== 0) throw new Error('RecruitOS interview registry returned an inconsistent compatibility marker.');
    return {
      rows: [], total: 0, page: query.page, pageSize: query.pageSize,
      projectionReady: false, source: 'workspace_compatibility',
    };
  }
  if (data.rows.length > query.pageSize
    || (data.rows.length > 0 && data.total < query.offset + data.rows.length)
    || (data.rows.length === 0 && query.offset < data.total)) {
    throw new Error('RecruitOS interview registry returned an invalid page size.');
  }
  const rows = data.rows.map((row) => {
    const mapped = interviewListRow(row);
    if (!mapped.id || !mapped.candidateId || !ALLOWED_STATUSES.has(mapped.status)
      || !ALLOWED_TYPES.has(mapped.type) || (mapped.outcome && !ALLOWED_OUTCOMES.has(mapped.outcome))
      || !/^\d{4}-\d{2}-\d{2}$/.test(mapped.date)
      || !/^\d{2}:\d{2}$/.test(mapped.time)
      || !mapped.timeZone || !Number.isInteger(mapped.durationMinutes)
      || mapped.durationMinutes < 15 || mapped.durationMinutes > 480 || mapped.durationMinutes % 5 !== 0) {
      throw new Error('RecruitOS interview registry returned an invalid interview row.');
    }
    const date = dateParam(mapped.date, 'Interview date');
    if (date.error) throw new Error('RecruitOS interview registry returned an invalid interview date.');
    if (mapped.meetingLink && !/^https?:\/\/[^\s]+$/i.test(mapped.meetingLink)) {
      throw new Error('RecruitOS interview registry returned an invalid meeting link.');
    }
    if (new Set(mapped.history.map((event) => event.id)).size !== mapped.history.length
      || mapped.history.some((event) => !event.id || !event.action || !event.actorId || !event.at)) {
      throw new Error('RecruitOS interview registry returned invalid interview history.');
    }
    return mapped;
  });
  if (new Set(rows.map((row) => row.id)).size !== rows.length) {
    throw new Error('RecruitOS interview registry returned duplicate interview IDs.');
  }
  return {
    rows,
    total: data.total,
    page: query.page,
    pageSize: query.pageSize,
    projectionReady: true,
    source: 'relational',
  };
}
