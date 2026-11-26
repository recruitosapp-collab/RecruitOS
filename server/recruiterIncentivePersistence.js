const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function iso(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

function amountMinor(value) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0 || Math.abs(amount * 100 - Math.round(amount * 100)) > 0.000001) {
    throw new Error('Recruiter incentive amount must be positive with at most two decimal places.');
  }
  const minor = Math.round(amount * 100);
  if (!Number.isSafeInteger(minor)) throw new Error('Recruiter incentive amount exceeds the supported range.');
  return minor;
}

export function toRecruiterIncentivePersistenceRows({ changedIncentives, events }) {
  if (!Array.isArray(changedIncentives) || !Array.isArray(events)
    || changedIncentives.length !== events.length || !changedIncentives.length) {
    throw new Error('RecruitOS recruiter incentive persistence requires matching changed records and events.');
  }
  const byId = new Map();
  const incentiveRows = changedIncentives.map(({ recruiterId, incentive }) => {
    const incentiveId = String(incentive?.id ?? '').trim();
    const recruiterRecordId = String(recruiterId ?? '').trim();
    const number = String(incentive?.number ?? '').trim();
    const placementId = String(incentive?.placementId ?? '').trim();
    const candidateRecordId = String(incentive?.candidateId ?? '').trim();
    const currency = String(incentive?.currency || 'INR').trim().toUpperCase();
    const createdAt = iso(incentive?.createdAt);
    const updatedAt = iso(incentive?.updatedAt);
    const paidAt = incentive?.paidAt ? iso(incentive.paidAt) : null;
    const version = Number(incentive?.version);
    if (!incentiveId || incentiveId.length > 100 || !recruiterRecordId || recruiterRecordId.length > 128
      || !number || number.length > 40 || !placementId || placementId.length > 128
      || !candidateRecordId || candidateRecordId.length > 128 || !/^[A-Z]{3}$/.test(currency)
      || !createdAt || !updatedAt || !incentive.createdBy || !incentive.createdByName
      || !incentive.updatedBy || !incentive.updatedByName || !Number.isSafeInteger(version) || version < 1
      || (incentive.status === 'Paid' ? !paidAt : Boolean(paidAt))) {
      throw new Error('RecruitOS recruiter incentive identity or audit metadata is invalid.');
    }
    if (byId.has(incentiveId)) throw new Error('RecruitOS recruiter incentive IDs must be unique in a persistence batch.');
    const row = {
      incentive_id: incentiveId,
      reference_number: number,
      recruiter_record_id: recruiterRecordId,
      placement_id: placementId,
      candidate_record_id: candidateRecordId,
      amount_minor: amountMinor(incentive.amount),
      currency,
      due_date: incentive.dueDate || null,
      note: String(incentive.note || ''),
      status: String(incentive.status || ''),
      created_at: createdAt,
      created_by: String(incentive.createdBy),
      created_by_name: String(incentive.createdByName),
      updated_at: updatedAt,
      updated_by: String(incentive.updatedBy),
      updated_by_name: String(incentive.updatedByName),
      paid_at: paidAt,
      version,
      snapshot: incentive,
    };
    byId.set(incentiveId, row);
    return row;
  });

  const eventIds = new Set();
  const incentiveEventRows = events.map((event) => {
    const eventId = String(event?.id || '').trim();
    const incentiveId = String(event?.incentiveId || '').trim();
    const row = byId.get(incentiveId);
    const occurredAt = iso(event?.at);
    const actorId = String(event?.actorId || '').trim();
    const actorName = String(event?.actorName || '').trim();
    if (!UUID_PATTERN.test(eventId) || eventIds.has(eventId) || !row
      || !['created', 'status_changed'].includes(event.action) || !occurredAt
      || !actorId || actorId.length > 128 || !actorName || actorName.length > 120
      || event.toStatus !== row.status || event.recruiterId !== row.recruiter_record_id
      || (event.action === 'created' && (event.fromStatus || event.toStatus !== 'Draft'))
      || (event.action === 'status_changed' && !event.fromStatus)
      || (event.action === 'created' && (actorId !== row.created_by || occurredAt !== row.created_at))
      || (event.action === 'status_changed' && (actorId !== row.updated_by || occurredAt !== row.updated_at))) {
      throw new Error('RecruitOS recruiter incentive event provenance is invalid or unlinked.');
    }
    eventIds.add(eventId);
    return {
      event_id: eventId,
      incentive_id: incentiveId,
      recruiter_record_id: row.recruiter_record_id,
      action: event.action,
      from_status: event.fromStatus || null,
      to_status: event.toStatus,
      actor_id: actorId,
      actor_name: actorName,
      occurred_at: occurredAt,
      note: String(event.note || ''),
    };
  });

  return { incentiveRows, incentiveEventRows, hasChanges: true };
}
