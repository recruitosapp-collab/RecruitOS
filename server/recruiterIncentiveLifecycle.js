const STATUSES = new Set(['Draft', 'Pending Approval', 'Approved', 'Paid']);
const NEXT_STATUS = Object.freeze({
  Draft: 'Pending Approval',
  'Pending Approval': 'Approved',
  Approved: 'Paid',
});
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SERVER_FIELDS = ['createdAt', 'createdBy', 'createdByName', 'updatedAt', 'updatedBy', 'updatedByName', 'paidAt', 'version', 'history'];

function fail(error, status = 400) {
  return { ok: false, error, status };
}

function rows(value, label) {
  if (value == null) return [];
  if (!Array.isArray(value)) throw new Error(`${label} must be a list.`);
  return value;
}

function same(a, b) {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

function text(value, max = 200) {
  const result = String(value ?? '').trim();
  if (result.length > max) throw new Error('Recruiter incentive field exceeds its allowed length.');
  return result;
}

function validDateOnly(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function timestamp(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? parsed.toISOString() : null;
}

function amountMinor(value) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0 || Math.abs(amount * 100 - Math.round(amount * 100)) > 0.000001) {
    throw new Error('Incentive amount must be positive and have no more than two decimal places.');
  }
  const minor = Math.round(amount * 100);
  if (!Number.isSafeInteger(minor)) throw new Error('Incentive amount exceeds the supported range.');
  return minor;
}

function uniqueById(items, id) {
  const matches = items.filter((item) => String(item?.id ?? '') === String(id));
  return matches.length === 1 ? matches[0] : null;
}

function placementBelongsToRecruiter(placement, recruiter) {
  const linkedRecruiterId = text(placement?.recruiterId, 128);
  if (linkedRecruiterId) return linkedRecruiterId === text(recruiter?.id, 128);
  const placementName = text(placement?.recruiter, 200).toLowerCase();
  const recruiterName = text(recruiter?.name, 200).toLowerCase();
  return Boolean(placementName && recruiterName && placementName === recruiterName);
}

function placementIncentiveAttributionChanged(before, after) {
  if (!before || !after) return true;
  const fieldsChanged = ['status', 'candidateId', 'clientId', 'requirementId', 'recruiterId', 'recruiter']
    .some((field) => !same(before[field] ?? '', after[field] ?? ''));
  const previousCurrency = String(before.currency || 'INR').trim().toUpperCase();
  const currentCurrency = String(after.currency || 'INR').trim().toUpperCase();
  return fieldsChanged || previousCurrency !== currentCurrency;
}

function historyIsValid(history, status) {
  return Array.isArray(history) && history.length > 0
    && history.every((entry) => entry && STATUSES.has(entry.status)
      && timestamp(entry.at) && typeof entry.by === 'string' && entry.by.trim())
    && history[history.length - 1].status === status;
}

function immutableFieldsMatch(next, previous) {
  for (const field of ['number', 'placementId', 'candidateId', 'candidate', 'role', 'client', 'amount', 'currency', 'dueDate', 'note', 'createdAt', 'createdBy', 'createdByName']) {
    if (!same(next?.[field], previous?.[field])) return false;
  }
  return true;
}

export function applyRecruiterIncentiveLifecycle(workspace, previousWorkspace, actor, { at, idFactory } = {}) {
  try {
    if (!workspace || typeof workspace !== 'object' || Array.isArray(workspace)
      || !workspace.workspaceData || typeof workspace.workspaceData !== 'object' || Array.isArray(workspace.workspaceData)) {
      return fail('Recruiter incentive workspace data is invalid.');
    }
    if (typeof idFactory !== 'function') return fail('A secure incentive event ID generator is required.', 503);
    const occurredAt = timestamp(at);
    if (!occurredAt) return fail('A valid server timestamp is required.', 503);

    const data = workspace.workspaceData;
    const previousData = previousWorkspace?.workspaceData || {};
    const recruiters = rows(data.Recruiters, 'Recruiters');
    const previousRecruiters = rows(previousData.Recruiters, 'Previous recruiters');
    const placements = rows(data.Placements, 'Placements');
    const previousPlacements = rows(previousData.Placements, 'Previous placements');
    const previousById = new Map();
    const previousIds = new Set();

    for (const recruiter of previousRecruiters) {
      for (const incentive of rows(recruiter?.incentives, 'Previous recruiter incentives')) {
        const id = text(incentive?.id, 100);
        if (!id) continue;
        if (previousById.has(id)) return fail('Existing recruiter incentive IDs are ambiguous.');
        previousIds.add(id);
        previousById.set(id, { recruiterId: text(recruiter?.id, 128), incentive });
      }
    }

    const actorId = text(actor?.id, 128);
    const actorName = text(actor?.name || actor?.email || actor?.id, 120);
    const seenIds = new Set();
    const seenNumbers = new Set();
    const nextById = new Set();
    const nextRecruiters = [];
    const changedIncentives = [];
    const events = [];

    for (const recruiter of recruiters) {
      const recruiterId = text(recruiter?.id, 128);
      if (!recruiterId) return fail('Each recruiter must have an ID before incentives can be recorded.');
      const oldRecruiter = previousRecruiters.find((item) => text(item?.id, 128) === recruiterId);
      const incoming = rows(recruiter.incentives, 'Recruiter incentives');
      const oldIncentives = rows(oldRecruiter?.incentives, 'Previous recruiter incentives');
      const oldById = new Map(oldIncentives.map((item) => [text(item?.id, 100), item]));
      const normalized = [];

      for (const source of incoming) {
        if (!source || typeof source !== 'object' || Array.isArray(source)) return fail('An incentive record is invalid.');
        let id = text(source.id, 100);
        if (!id) return fail('Every recruiter incentive requires a record ID.');
        if (seenIds.has(id)) return fail('Recruiter incentive IDs must be unique across the workspace.');
        seenIds.add(id);
        nextById.add(id);

        const previous = oldById.get(id);
        const number = text(source.number, 40);
        if (number) {
          if (seenNumbers.has(number)) return fail('Recruiter incentive reference numbers must be unique across the workspace.');
          seenNumbers.add(number);
        } else if (!previous) {
          return fail('Every new recruiter incentive requires a reference number.');
        }
        const previousGlobal = previousById.get(id);
        if (previousGlobal && previousGlobal.recruiterId !== recruiterId) {
          return fail('An incentive cannot be moved to another recruiter.');
        }

        if (!previous) {
          if (previousIds.has(id)) return fail('An existing incentive cannot be recreated under another recruiter.');
          if (!actorId || !actorName) return fail('An authenticated actor is required to create an incentive.', 401);
          if (source.status !== 'Draft') return fail('New recruiter incentives must start as Draft.');
          if (SERVER_FIELDS.some((field) => Object.prototype.hasOwnProperty.call(source, field))) {
            return fail('Incentive creator, timestamps, payment state and history are server-generated.');
          }
          const placementId = text(source.placementId, 128);
          const placement = uniqueById(placements, placementId);
          if (!placement || placement.status !== 'Joined' || !placementBelongsToRecruiter(placement, recruiter)) {
            return fail('A new incentive must link to a Joined placement owned by the selected recruiter.');
          }
          const candidateId = text(placement.candidateId, 128);
          if (!candidateId || (source.candidateId && text(source.candidateId, 128) !== candidateId)) {
            return fail('The incentive candidate must match the linked placement.');
          }
          const minor = amountMinor(source.amount);
          const dueDate = source.dueDate ? text(source.dueDate, 10) : '';
          if (dueDate && !validDateOnly(dueDate)) return fail('Incentive due date must be a valid calendar date.');
          const note = typeof source.note === 'string' ? source.note.trim() : '';
          if (note.length > 500) return fail('Incentive notes must be 500 characters or fewer.');
          const placementCurrency = String(placement.currency || 'INR').trim().toUpperCase();
          const currency = String(source.currency || placementCurrency).trim().toUpperCase();
          if (currency.length !== 3 || !/^[A-Z]{3}$/.test(currency)) return fail('Incentive currency must be a three-letter ISO code.');
          if (currency !== placementCurrency) return fail('Incentive currency must match the linked placement currency.');

          const eventId = String(idFactory()).toLowerCase();
          if (!UUID_PATTERN.test(eventId)) return fail('The incentive event ID generator returned an invalid UUID.', 503);
          const record = {
            ...source,
            id,
            number,
            placementId,
            candidateId,
            candidate: text(placement.candidate, 200),
            role: text(placement.role, 200),
            client: text(placement.client, 200),
            amount: minor / 100,
            currency,
            dueDate,
            note,
            status: 'Draft',
            createdAt: occurredAt,
            createdBy: actorId,
            createdByName: actorName,
            updatedAt: occurredAt,
            updatedBy: actorId,
            updatedByName: actorName,
            paidAt: '',
            version: 1,
            history: [{ status: 'Draft', at: occurredAt, by: actorName, actorId, eventId }],
          };
          normalized.push(record);
          changedIncentives.push({ recruiterId, incentive: record });
          events.push({
            id: eventId, incentiveId: id, recruiterId, action: 'created',
            fromStatus: '', toStatus: 'Draft', actorId, actorName, at: occurredAt, note: '',
          });
          continue;
        }

        if (!immutableFieldsMatch(source, previous)) {
          return fail('Existing incentive commercial details and placement attribution cannot be changed.');
        }
        const previousPlacement = uniqueById(previousPlacements, previous.placementId);
        const currentPlacement = uniqueById(placements, previous.placementId);
        if (previousPlacement && placementIncentiveAttributionChanged(previousPlacement, currentPlacement)) {
          return fail('A placement linked to a recruiter incentive cannot be changed, deleted or reassigned.');
        }
        const status = text(source.status, 40);
        if (status === previous.status) {
          if (!same(source.history, previous.history) || !same(source.paidAt, previous.paidAt)
            || !same(source.createdBy, previous.createdBy) || !same(source.updatedAt, previous.updatedAt)
            || !same(source.updatedBy, previous.updatedBy)) {
            return fail('Incentive history and payment metadata can change only through a valid server transition.');
          }
          normalized.push(previous);
          continue;
        }

        if (!actorId || !actorName) return fail('An authenticated actor is required to change incentive status.', 401);
        if (!previousPlacement || !currentPlacement || currentPlacement.status !== 'Joined'
          || placementIncentiveAttributionChanged(previousPlacement, currentPlacement)
          || !placementBelongsToRecruiter(currentPlacement, recruiter)
          || text(currentPlacement.candidateId, 128) !== text(previous.candidateId, 128)) {
          return fail('Only an unchanged Joined placement owned by this recruiter can advance an incentive.');
        }
        if (!STATUSES.has(previous.status) || NEXT_STATUS[previous.status] !== status) {
          return fail('Recruiter incentives must move Draft → Pending Approval → Approved → Paid.');
        }
        if (!historyIsValid(previous.history, previous.status)) {
          return fail('Legacy incentive history must be reviewed before another status transition.');
        }
        if (!same(source.history, previous.history) || !same(source.paidAt, previous.paidAt)) {
          return fail('Client-supplied incentive history and payment timestamps are not accepted.');
        }
        const eventId = String(idFactory()).toLowerCase();
        if (!UUID_PATTERN.test(eventId)) return fail('The incentive event ID generator returned an invalid UUID.', 503);
        const record = {
          ...previous,
          status,
          paidAt: status === 'Paid' ? occurredAt : '',
          updatedAt: occurredAt,
          updatedBy: actorId,
          updatedByName: actorName,
          version: Math.max(1, Number(previous.version) || 1) + 1,
          history: [...previous.history, { status, at: occurredAt, by: actorName, actorId, eventId }],
        };
        normalized.push(record);
        changedIncentives.push({ recruiterId, incentive: record });
        events.push({
          id: eventId, incentiveId: id, recruiterId, action: 'status_changed',
          fromStatus: previous.status, toStatus: status, actorId, actorName, at: occurredAt, note: '',
        });
      }

      nextRecruiters.push({ ...recruiter, incentives: normalized });
    }

    for (const id of previousById.keys()) {
      if (!nextById.has(id)) return fail('Recorded recruiter incentives cannot be deleted; preserve approval and payment history.');
    }

    const placementTotals = new Map();
    for (const recruiter of nextRecruiters) {
      for (const incentive of rows(recruiter.incentives, 'Recruiter incentives')) {
        const placementId = text(incentive.placementId, 128);
        let minor;
        try { minor = amountMinor(incentive.amount); } catch { continue; }
        placementTotals.set(placementId, (placementTotals.get(placementId) || 0) + minor);
      }
    }
    for (const [placementId, totalMinor] of placementTotals) {
      const placement = uniqueById(placements, placementId);
      const recruiter = nextRecruiters.find((item) => text(item?.id, 128) === text(placement?.recruiterId, 128))
        || nextRecruiters.find((item) => text(item?.name, 200).toLowerCase() === text(placement?.recruiter, 200).toLowerCase());
      const capMinor = Number(recruiter?.incentivePerPlacement) > 0 ? amountMinor(recruiter.incentivePerPlacement) : 0;
      if (capMinor > 0 && totalMinor > capMinor) {
        return fail(`Total incentives for placement ${placementId} exceed the configured per-placement limit.`);
      }
    }

    if (!changedIncentives.length) return { ok: true, workspace, changedIncentives: [], events: [], hasChanges: false };
    return {
      ok: true,
      workspace: { ...workspace, workspaceData: { ...data, Recruiters: nextRecruiters } },
      changedIncentives,
      events,
      hasChanges: true,
    };
  } catch (error) {
    return fail(error?.message || 'Recruiter incentive data is invalid.');
  }
}
