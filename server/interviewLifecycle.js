const STATUSES = new Set(['Scheduled', 'Awaiting Feedback', 'Completed', 'Cancelled']);
const OUTCOMES = new Set(['', 'Positive', 'Hold', 'Negative', 'Reschedule']);
const TYPES = new Set(['Video', 'Phone', 'In-person']);
const ACTIVE_SUBMISSION_STAGES = new Set(['Submitted', 'Screening', 'Shortlisted', 'Interview', 'Offer']);
const CLOSED_REQUIREMENT_STATUSES = new Set(['closed', 'filled', 'cancelled', 'on hold', 'hold', 'inactive', 'archived', 'completed']);
const TRANSITIONS = {
  Scheduled: new Set(['Scheduled', 'Awaiting Feedback', 'Completed', 'Cancelled']),
  'Awaiting Feedback': new Set(['Awaiting Feedback', 'Scheduled', 'Completed', 'Cancelled']),
  Completed: new Set(['Completed']),
  Cancelled: new Set(['Cancelled']),
};
const TRACKED_FIELDS = [
  'candidateId', 'requirementId', 'clientId', 'candidate', 'role', 'client',
  'round', 'date', 'time', 'timeZone', 'durationMinutes', 'type', 'interviewer', 'meetingLink',
  'status', 'outcome', 'feedback', 'followUpDate', 'cancelReason',
];

const fail = (error, status = 400) => ({ ok: false, error, status });
const idOf = (value) => value == null ? '' : String(value);
const normalize = (value) => String(value ?? '').trim().toLocaleLowerCase();
const changed = (left, right) => JSON.stringify(left ?? null) !== JSON.stringify(right ?? null);
const has = (object, key) => Object.prototype.hasOwnProperty.call(object || {}, key);

function validDateOnly(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00.000Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function validTime(value) {
  return typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function validTimestamp(value) {
  if (typeof value !== 'string' || !value.trim()) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString() === value;
}

function zonedParts(epoch, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(epoch));
  return Object.fromEntries(parts.filter((part) => part.type !== 'literal').map((part) => [part.type, part.value]));
}

function zonedOffsetAt(epoch, timeZone) {
  const parts = zonedParts(epoch, timeZone);
  const localAsUtc = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute));
  return localAsUtc - epoch;
}

function localDateTimeEpoch(date, time, timeZone) {
  try {
    const [year, month, day] = date.split('-').map(Number);
    const [hour, minute] = time.split(':').map(Number);
    const wallClock = Date.UTC(year, month - 1, day, hour, minute);
    const offsets = new Set([-36, 0, 36].map((hours) => zonedOffsetAt(wallClock + hours * 60 * 60 * 1000, timeZone)));
    const matches = [];
    for (const offset of offsets) {
      const epoch = wallClock - offset;
      const parts = zonedParts(epoch, timeZone);
      if (Number(parts.year) === year && Number(parts.month) === month && Number(parts.day) === day
        && Number(parts.hour) === hour && Number(parts.minute) === minute) matches.push(epoch);
    }
    const unique = [...new Set(matches)];
    return unique.length === 1 ? unique[0] : null;
  } catch {
    return null;
  }
}

function scheduledInterval(record) {
  const start = localDateTimeEpoch(record.date, record.time, record.timeZone);
  if (start == null) return null;
  return { start, end: start + Number(record.durationMinutes || 60) * 60 * 1000 };
}

function findById(rows, id) {
  if (!Array.isArray(rows) || !idOf(id)) return [];
  return rows.filter((row) => idOf(row?.id) === idOf(id));
}

function findClient(workspace, id, name) {
  const rows = Array.isArray(workspace?.clients) ? workspace.clients : [];
  if (idOf(id)) {
    const matches = findById(rows, id);
    return matches.length === 1 ? matches[0] : null;
  }
  if (!normalize(name)) return null;
  const matches = rows.filter((row) => [row?.company, row?.name].some((value) => normalize(value) === normalize(name)));
  return matches.length === 1 ? matches[0] : null;
}

function candidateHasRequirement(candidate, requirement) {
  const submissions = Array.isArray(candidate?.submissions) ? candidate.submissions : [];
  return submissions.filter((submission) => idOf(submission?.requirementId) === idOf(requirement?.id));
}

function safeSnapshot(record) {
  return Object.fromEntries(TRACKED_FIELDS.map((field) => [
    field,
    field === 'durationMinutes' ? Number(record?.durationMinutes || 60) : record?.[field] ?? '',
  ]));
}

function applyInterviewLifecycle(nextWorkspace, previousWorkspace, actor, options = {}) {
  const at = options.at || new Date().toISOString();
  const today = options.today || at.slice(0, 10);
  const defaultTimeZone = options.timeZone || 'Asia/Kolkata';
  const idFactory = typeof options.idFactory === 'function' ? options.idFactory : () => '';
  const actorId = idOf(actor?.id || actor?.userId);
  const actorName = String(actor?.name || 'Workspace user').trim().slice(0, 120);

  if (!actorId) return fail('An authenticated workspace actor is required to change interviews.', 403);
  if (!validTimestamp(at) || !validDateOnly(today)) return fail('Interview audit time or agency date is invalid.', 500);
  if (!nextWorkspace || typeof nextWorkspace !== 'object' || Array.isArray(nextWorkspace)) return fail('Workspace data is invalid.');
  if (nextWorkspace.interviews != null && !Array.isArray(nextWorkspace.interviews)) return fail('Interview records must be stored as a list.');
  const previousCandidates = Array.isArray(previousWorkspace?.candidates) ? previousWorkspace.candidates : [];
  const previousCandidatesById = new Map(previousCandidates.filter((row) => row?.id != null).map((row) => [idOf(row.id), row]));
  const consentStampedCandidates = Array.isArray(nextWorkspace.candidates)
    ? nextWorkspace.candidates.map((candidate) => {
      const previousCandidate = previousCandidatesById.get(idOf(candidate?.id));
      if (previousCandidate && candidate?.consentStatus === 'Withdrawn'
        && previousCandidate.consentStatus !== 'Withdrawn') {
        // The API server owns the withdrawal timestamp; clients cannot choose it.
        return { ...candidate, consentWithdrawnAt: at };
      }
      return candidate;
    })
    : nextWorkspace.candidates;
  const workspaceInput = {
    ...nextWorkspace,
    ...(Array.isArray(nextWorkspace.candidates) ? { candidates: consentStampedCandidates } : {}),
    ...(Array.isArray(nextWorkspace.interviews) ? {} : { interviews: [] }),
  };

  const previousRows = Array.isArray(previousWorkspace?.interviews) ? previousWorkspace.interviews : [];
  const previousById = new Map(previousRows.filter((row) => row?.id != null).map((row) => [idOf(row.id), row]));
  const seenIds = new Set();
  const seenCodes = new Set();
  const changedIds = new Set();
  const outputRows = [];
  const persistenceEvents = [];

  for (const source of workspaceInput.interviews) {
    if (!source || typeof source !== 'object' || Array.isArray(source)) return fail('Each interview must be a structured record.');
    const id = idOf(source.id);
    if (!id || id.length > 100) return fail('Every interview needs a valid record ID.');
    if (seenIds.has(id)) return fail('Interview record IDs must be unique within the workspace.');
    seenIds.add(id);

    const previous = previousById.get(id) || null;
    if (previous && has(source, 'history') && changed(source.history, previous.history || [])) {
      return fail('Interview history is server-managed and cannot be rewritten.');
    }
    if (!previous && has(source, 'history') && (!Array.isArray(source.history) || source.history.length)) {
      return fail('New interviews cannot supply their own activity history.');
    }

    const recordCode = String(previous?.recordCode || source.recordCode || '').trim();
    if (!recordCode || recordCode.length > 40) return fail('A valid interview reference is required.');
    const codeKey = recordCode.toLocaleLowerCase();
    if (seenCodes.has(codeKey)) return fail('Interview references must be unique within the workspace.');
    seenCodes.add(codeKey);
    if (previous && String(source.recordCode || previous.recordCode) !== String(previous.recordCode)) {
      return fail('Interview references cannot be changed after creation.');
    }

    const candidateId = idOf(source.candidateId || previous?.candidateId);
    let candidate = candidateId ? findById(workspaceInput.candidates, candidateId) : [];
    if (!candidateId && !previous) return fail('A new interview must link to one candidate by record ID.');
    if (candidate.length !== 1 && previous && !candidateId) {
      const matches = (workspaceInput.candidates || []).filter((row) => normalize(row?.name) === normalize(source.candidate || previous.candidate));
      if (matches.length !== 1) return fail('The legacy interview candidate must be resolved to one workspace candidate before editing.');
      candidate = matches;
    }
    if (candidate.length !== 1) return fail('The interview candidate could not be found uniquely in this workspace.');
    candidate = candidate[0];
    if (source.candidate && normalize(source.candidate) !== normalize(candidate.name)) {
      return fail('The interview candidate name does not match the selected workspace candidate.');
    }

    const requirementId = idOf(source.requirementId || previous?.requirementId);
    let requirement = null;
    let clientId = idOf(source.clientId || previous?.clientId);
    let client = null;
    let submissionMatches = [];
    if (requirementId) {
      const matches = findById(workspaceInput.requirements, requirementId);
      if (matches.length !== 1) return fail('The interview requirement could not be found uniquely in this workspace.');
      requirement = matches[0];
      submissionMatches = candidateHasRequirement(candidate, requirement);
      const requirementChanged = !previous || idOf(previous.requirementId) !== requirementId;
      if (submissionMatches.length > 1) return fail('The candidate has duplicate submissions to this requirement; resolve them before scheduling.');
      if (requirementChanged && submissionMatches.length !== 1) {
        return fail('The candidate must have exactly one submission to the selected requirement before an interview can be scheduled.');
      }
      if (requirement.clientId) {
        if (clientId && clientId !== idOf(requirement.clientId)) return fail('The interview requirement and client must belong to the same workspace relationship.');
        clientId = idOf(requirement.clientId);
      }
      client = findClient(nextWorkspace, clientId, requirement.client);
      if (!client) return fail('The interview requirement must resolve to one client in this workspace.');
      if (requirement.client && normalize(requirement.client) !== normalize(client.company || client.name)) {
        return fail('The interview requirement client snapshot does not match its linked client.');
      }
      if (source.role && normalize(source.role) !== normalize(requirement.role)) return fail('The interview position must match the selected requirement.');
      if (source.client && normalize(source.client) !== normalize(client.company || client.name)) return fail('The interview client must match the selected requirement.');
    } else {
      const clientName = String(source.client ?? previous?.client ?? '').trim();
      if (clientId) {
        client = findClient(workspaceInput, clientId, clientName);
        if (!client) return fail('The interview client must resolve to one client in this workspace.');
        if (clientName && normalize(clientName) !== normalize(client.company || client.name)) {
          return fail('The interview client name does not match the selected workspace client.');
        }
        clientId = idOf(client.id);
      } else if (clientName) {
        const matches = (workspaceInput.clients || []).filter((row) => [row?.company, row?.name].some((value) => normalize(value) === normalize(clientName)));
        if (matches.length === 1) {
          client = matches[0];
          clientId = idOf(client.id);
        } else if (!(previous && !previous.clientId && normalize(clientName) === normalize(previous.client))) {
          return fail('The interview client must resolve to one client in this workspace.');
        }
      }
    }

    const role = String(requirement?.role || source.role || previous?.role || '').trim();
    if (!role || role.length > 200) return fail('Interview position is required and cannot exceed 200 characters.');
    const round = String(source.round ?? previous?.round ?? (previous ? '' : 'Round 1')).trim();
    if ((!previous && !round) || round.length > 80) return fail('Interview round is required and cannot exceed 80 characters.');
    const date = String(source.date || previous?.date || '');
    const time = String(source.time || previous?.time || '');
    const timeZone = String(source.timeZone || previous?.timeZone || defaultTimeZone).trim();
    const durationRaw = source.durationMinutes ?? previous?.durationMinutes ?? 60;
    const durationMinutes = Number(durationRaw);
    const type = String(source.type || previous?.type || 'Video');
    const requestedStatus = String(source.status || previous?.status || 'Scheduled');
    const consentValid = candidate.consentStatus === 'Captured' && validDateOnly(candidate.consentDate);
    const autoCancelForConsent = Boolean(previous && ['Scheduled', 'Awaiting Feedback'].includes(String(previous.status || 'Scheduled')) && !consentValid);
    const status = autoCancelForConsent ? 'Cancelled' : requestedStatus;
    const outcome = autoCancelForConsent ? '' : String(source.outcome ?? previous?.outcome ?? '');
    const interviewer = String(source.interviewer ?? previous?.interviewer ?? '').trim();
    const feedback = String(source.feedback ?? previous?.feedback ?? '');
    const followUpDate = autoCancelForConsent ? '' : String(source.followUpDate ?? previous?.followUpDate ?? '');
    const meetingLink = String(source.meetingLink ?? previous?.meetingLink ?? '');
    const cancelReason = autoCancelForConsent
      ? (candidate.consentStatus === 'Withdrawn' ? 'Candidate consent withdrawn' : 'Valid dated candidate consent is unavailable')
      : String(previous?.cancelReason || '');

    if (!validDateOnly(date)) return fail('Interview date must be a real calendar date.');
    if (!validTime(time)) return fail('Interview time must use 24-hour HH:mm format.');
    try { new Intl.DateTimeFormat('en-US', { timeZone }).format(new Date(at)); }
    catch { return fail('Interview time zone must be a valid IANA time zone.'); }
    if (!Number.isInteger(durationMinutes) || durationMinutes < 15 || durationMinutes > 480 || durationMinutes % 5 !== 0) {
      return fail('Interview duration must be a 5-minute increment between 15 and 480 minutes.');
    }
    if (!TYPES.has(type)) return fail('Interview type must be Video, Phone or In-person.');
    if (!STATUSES.has(status)) return fail('Interview status is not supported.');
    if (!OUTCOMES.has(outcome)) return fail('Interview outcome is not supported.');
    if (interviewer.length > 200) return fail('Interviewer name cannot exceed 200 characters.');
    if (feedback.length > 5000) return fail('Interview feedback cannot exceed 5,000 characters.');
    if (meetingLink.length > 2048) return fail('Meeting link cannot exceed 2,048 characters.');
    if (meetingLink) {
      const match = /^https?:\/\/([a-z0-9.-]+|\[[0-9a-f:]+\])(?::([0-9]{1,5}))?(?:[/?#][^\s]*)?$/i.exec(meetingLink);
      const host = match?.[1] || '';
      const port = match?.[2] ? Number(match[2]) : null;
      if (!match || !host || host.includes('..') || host.startsWith('.') || host.endsWith('.') || (port !== null && (port < 1 || port > 65535))) {
        return fail('Meeting link must be a valid HTTP or HTTPS URL.');
      }
    }
    if (followUpDate && !validDateOnly(followUpDate)) return fail('Interview follow-up date must be a real calendar date.');
    if (followUpDate && followUpDate < date) return fail('Interview follow-up cannot be earlier than the interview date.');
    if (status === 'Awaiting Feedback' && !followUpDate) return fail('A follow-up date is required while feedback is outstanding.');
    if (status === 'Completed' && !['Positive', 'Hold', 'Negative'].includes(outcome)) return fail('A completed interview needs a Positive, Hold or Negative outcome.');
    if (status === 'Completed' && date > today) return fail('A future interview cannot be marked completed.');
    if (status === 'Scheduled' && outcome && outcome !== 'Reschedule') return fail('A scheduled interview cannot carry a final interview outcome.');
    if (status === 'Awaiting Feedback' && outcome) return fail('An interview awaiting feedback cannot have a final outcome.');
    if (status === 'Cancelled' && outcome) return fail('A cancelled interview cannot carry an interview outcome.');

    const previousStatus = previous ? String(previous.status || 'Scheduled') : '';
    const scheduleChanged = Boolean(previous && (
      changed(previous.date || '', date)
      || changed(previous.time || '', time)
      || changed(previous.timeZone || '', timeZone)
      || Number(previous.durationMinutes || 60) !== durationMinutes
      || normalize(previous.interviewer) !== normalize(interviewer)
    ));
    const needsConsent = !previous || scheduleChanged || (previousStatus !== 'Scheduled' && status === 'Scheduled');
    if (needsConsent && !consentValid && !autoCancelForConsent) {
      return fail('A valid, dated Captured candidate consent is required before scheduling or changing an interview.');
    }
    const needsActiveSubmission = Boolean(requirement && (!previous || scheduleChanged || (previousStatus !== 'Scheduled' && status === 'Scheduled')));
    if (needsActiveSubmission) {
      const activeSubmissions = submissionMatches.filter((submission) => ACTIVE_SUBMISSION_STAGES.has(normalize(submission?.stage).replace(/^./, (letter) => letter.toUpperCase())));
      if (activeSubmissions.length !== 1) {
        return fail('The candidate must have exactly one active submission for the linked requirement before an interview is scheduled.');
      }
      if (requirement.status && CLOSED_REQUIREMENT_STATUSES.has(normalize(requirement.status))) {
        return fail('Interviews cannot be scheduled against a closed or inactive requirement.');
      }
    }
    if (!previous && status !== 'Scheduled') return fail('A new interview must start in Scheduled status.');
    if (!previous && date < today) return fail('A new interview cannot be scheduled in the past.');
    if (previous && !TRANSITIONS[previousStatus]?.has(status)) return fail('Interview status must follow the allowed scheduling lifecycle.');
    if (previous && ['Completed', 'Cancelled'].includes(previousStatus)) {
      const oldSnapshot = safeSnapshot(previous);
      const newSnapshot = { ...safeSnapshot(source), candidateId, requirementId, clientId, candidate: String(candidate.name || ''), role, client: String(client?.company || client?.name || source.client || previous?.client || '').trim(), round, date, time, timeZone, durationMinutes, type, interviewer, meetingLink, status, outcome, feedback, followUpDate, cancelReason };
      if (changed(oldSnapshot, newSnapshot)) return fail('Completed or cancelled interviews are immutable; create a new interview for another round.');
    }
    if (previous && previousStatus !== 'Scheduled' && ['candidateId', 'requirementId', 'clientId'].some((field) => changed(previous[field] || '', field === 'candidateId' ? candidateId : field === 'requirementId' ? requirementId : clientId))) {
      return fail('Candidate, requirement and client links are locked after an interview leaves Scheduled status.');
    }
    if (previous && previousStatus === 'Awaiting Feedback' && status === 'Scheduled' && !scheduleChanged) {
      return fail('Rescheduling an interview awaiting feedback must change its date, time or time zone.');
    }
    if (previous && previousStatus === 'Awaiting Feedback' && scheduleChanged && status !== 'Scheduled') {
      return fail('An interview awaiting feedback must return to Scheduled when its date, time or time zone changes.');
    }
    if (previous && scheduleChanged && date < today) return fail('A rescheduled interview must be in the future.');
    if (outcome === 'Reschedule' && (!previous || status !== 'Scheduled' || !scheduleChanged)) {
      return fail('A Reschedule outcome must include a new scheduled date or time.');
    }

    const interval = scheduledInterval({ date, time, timeZone, durationMinutes });
    const record = {
      ...source,
      id,
      recordCode,
      candidateId: idOf(candidate.id),
      candidate: String(candidate.name || ''),
      candidateCode: String(candidate.recordCode || source.candidateCode || ''),
      requirementId,
      clientId,
      role,
      client: String(client?.company || client?.name || source.client || previous?.client || '').trim(),
      round,
      date,
      time,
      timeZone,
      durationMinutes,
      type,
      interviewer,
      meetingLink,
      status,
      outcome,
      feedback,
      followUpDate,
      cancelReason,
      createdAt: previous?.createdAt || at,
      createdBy: previous?.createdBy || actorId,
      updatedAt: at,
      updatedBy: actorId,
    };
    const oldSnapshot = previous ? safeSnapshot(previous) : {};
    const newSnapshot = safeSnapshot(record);
    const changes = previous
      ? TRACKED_FIELDS.filter((field) => changed(oldSnapshot[field], newSnapshot[field]))
      : ['created'];
    if (!previous || changes.length) changedIds.add(id);
    let history = Array.isArray(previous?.history) ? previous.history : [];
    if (!previous || changes.length) {
      let eventId = '';
      try { eventId = idOf(idFactory()); } catch {}
      if (!eventId || history.some((event) => idOf(event?.id) === eventId)) return fail('A secure interview history event ID could not be generated.', 500);
      const action = !previous ? 'scheduled'
        : scheduleChanged ? 'rescheduled'
          : status !== previousStatus && status === 'Completed' ? 'feedback_recorded'
            : status !== previousStatus ? 'status_changed'
              : ['feedback', 'outcome'].some((field) => changes.includes(field)) ? 'feedback_updated'
                : 'updated';
      const historyEvent = {
        id: eventId,
        action: autoCancelForConsent ? 'cancelled_consent' : action,
        changes,
        from: previous ? oldSnapshot : {},
        to: newSnapshot,
        actorId,
        actorName,
        at,
        ...(autoCancelForConsent ? { reason: cancelReason } : {}),
      };
      history = [...history, historyEvent];
      persistenceEvents.push({ id:eventId,interviewId:id,recordCode,candidateId:idOf(candidate.id),requirementId,clientId,action:historyEvent.action,changes,from:historyEvent.from,to:historyEvent.to,actorId,actorName,at,...(autoCancelForConsent?{reason:cancelReason}:{}) });
    }
    if (previous && changes.length === 0) {
      record.updatedAt = previous.updatedAt || at;
      record.updatedBy = previous.updatedBy || actorId;
    }
    if (previous?.startAtUtc) record.startAtUtc=previous.startAtUtc; else delete record.startAtUtc;
    if (previous?.endAtUtc) record.endAtUtc=previous.endAtUtc; else delete record.endAtUtc;
    if (!previous || changes.length) { record.startAtUtc=interval?new Date(interval.start).toISOString():null; record.endAtUtc=interval?new Date(interval.end).toISOString():null; }
    record.history = history;
    outputRows.push(record);
  }

  for (const previous of previousRows) {
    if (!seenIds.has(idOf(previous?.id))) return fail('Interview records cannot be deleted; cancel the interview to preserve its audit history.');
  }

  const scheduled = outputRows.filter((record) => record.status === 'Scheduled');
  const intervals = new Map();
  for (const record of scheduled) {
    const interval = scheduledInterval(record);
    if (!interval && changedIds.has(idOf(record.id))) {
      return fail('Interview local time is ambiguous or does not exist in the selected time zone.');
    }
    intervals.set(idOf(record.id), interval);
  }
  for (let index = 0; index < scheduled.length; index += 1) {
    const current = scheduled[index];
    const currentInterval = intervals.get(idOf(current.id));
    if (!currentInterval) continue;
    for (let otherIndex = index + 1; otherIndex < scheduled.length; otherIndex += 1) {
      const other = scheduled[otherIndex];
      if (!changedIds.has(idOf(current.id)) && !changedIds.has(idOf(other.id))) continue;
      const otherInterval = intervals.get(idOf(other.id));
      if (!otherInterval || currentInterval.start >= otherInterval.end || otherInterval.start >= currentInterval.end) continue;
      if (idOf(current.candidateId) && idOf(current.candidateId) === idOf(other.candidateId)) {
        return fail(`Candidate already has an overlapping scheduled interview (${other.recordCode}).`);
      }
      const currentInterviewer = normalize(current.interviewer);
      const otherInterviewer = normalize(other.interviewer);
      if (currentInterviewer && currentInterviewer === otherInterviewer) {
        return fail(`Interviewer "${current.interviewer}" already has an overlapping scheduled interview (${other.recordCode}).`);
      }
    }
  }

  return { ok:true,workspace:{...workspaceInput,interviews:outputRows},changedInterviews:outputRows.filter((record)=>changedIds.has(idOf(record.id))),events:persistenceEvents };
}

export { applyInterviewLifecycle };
