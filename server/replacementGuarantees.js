const CASE_STATUSES = new Set([
  'Not applicable',
  'Reported',
  'Under review',
  'Replacement in progress',
  'Resolved',
  'Declined',
])

const RESOLUTIONS = new Set(['Replacement candidate', 'Fee credit', 'Other'])
const TERMINAL = new Set(['Resolved', 'Declined'])
const TRANSITIONS = {
  'Not applicable': new Set(['Reported']),
  Reported: new Set(['Under review', 'Declined']),
  'Under review': new Set(['Replacement in progress', 'Resolved', 'Declined']),
  'Replacement in progress': new Set(['Resolved', 'Declined']),
  Resolved: new Set(),
  Declined: new Set(),
}
const CASE_EDIT_FIELDS = ['replacementCaseStatus', 'replacementReason', 'requestedResolution', 'resolutionNotes', 'replacementNotes']
const FROZEN_PLACEMENT_FIELDS = ['candidateId', 'candidate', 'clientId', 'client', 'requirementId', 'role', 'status', 'joiningDate', 'guaranteeDays', 'guaranteeUntil']

function resultError(error, status = 400) {
  return { ok: false, error, status }
}

function idOf(row) {
  return row?.id == null ? '' : String(row.id)
}

function same(a, b) {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
}

function validDateOnly(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(value + 'T00:00:00.000Z')
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function addDays(value, days) {
  const date = new Date(value + 'T00:00:00.000Z')
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

function normalized(value) {
  return String(value || '').trim().toLowerCase()
}

function uniqueLinkedRecord(rows, id, name, nameField) {
  if (!Array.isArray(rows)) return null
  const matches = id != null && id !== ''
    ? rows.filter((row) => idOf(row) === String(id))
    : rows.filter((row) => normalized(row?.[nameField]) === normalized(name))
  if (matches.length !== 1) return null
  if (name && normalized(matches[0]?.[nameField]) !== normalized(name)) return null
  return matches[0]
}

function validatePlacementLinks(placement, workspace) {
  const candidate = uniqueLinkedRecord(workspace.candidates, placement.candidateId, placement.candidate, 'name')
  if (!candidate) return 'Replacement cases must link to one unambiguous candidate in this workspace.'
  const client = uniqueLinkedRecord(workspace.clients, placement.clientId, placement.client, 'company')
  if (!client) return 'Replacement cases must link to one unambiguous client in this workspace.'
  if (placement.requirementId != null && placement.requirementId !== '') {
    const requirement = uniqueLinkedRecord(workspace.requirements, placement.requirementId, '', 'role')
    if (!requirement) return 'The placement requirement does not exist in this workspace.'
    const requirementClientMatches = requirement.clientId != null
      ? String(requirement.clientId) === idOf(client)
      : normalized(requirement.client) === normalized(client.company)
    if (!requirementClientMatches || (placement.role && normalized(requirement.role) !== normalized(placement.role))) {
      return 'The placement requirement must belong to the same client and role.'
    }
  }
  return ''
}

function validateJoinedPlacement(placement) {
  if (placement.status !== 'Joined') return 'A replacement claim can only be opened for a Joined placement.'
  if (!validDateOnly(placement.joiningDate)) return 'A Joined placement needs a valid joining date before its guarantee can be used.'
  const days = Number(placement.guaranteeDays || 0)
  if (!Number.isInteger(days) || days < 0 || days > 3650) return 'Replacement guarantee days must be a whole number between 0 and 3,650.'
  if (days > 0) placement.guaranteeUntil = addDays(placement.joiningDate, days)
  else placement.guaranteeUntil = ''
  return ''
}

function appendHistory(history, event, idFactory) {
  if (history.length >= 500) return null
  return [...history, { id: idFactory(), ...event }]
}

export function applyReplacementGuaranteeLifecycle(nextWorkspace, previousWorkspace, actor, options = {}) {
  const nextData = nextWorkspace?.workspaceData || {}
  const previousData = previousWorkspace?.workspaceData || {}
  const nextRows = nextData.Placements
  const previousRows = Array.isArray(previousData.Placements) ? previousData.Placements : []
  if (!Array.isArray(nextRows)) return resultError('Placement records are invalid.')

  const atDate = options.today || new Date().toISOString().slice(0, 10)
  const at = options.at || new Date().toISOString()
  const idFactory = options.idFactory
  if (typeof idFactory !== 'function') return resultError('A secure server ID generator is required.')
  if (!validDateOnly(atDate) || !Number.isFinite(new Date(at).getTime())) return resultError('Replacement audit time is invalid.')

  const previousById = new Map(previousRows.map((row) => [idOf(row), row]))
  const seenPlacementIds = new Set()
  const seenCaseIds = new Set()
  const placements = []

  for (const original of nextRows) {
    if (!original || original.id == null) return resultError('Every placement must have a stable record ID.')
    const id = idOf(original)
    if (seenPlacementIds.has(id)) return resultError('Duplicate placement IDs are not allowed.')
    seenPlacementIds.add(id)
    const previous = previousById.get(id) || null
    const placement = { ...original }
    const oldStatus = previous?.replacementCaseStatus || 'Not applicable'
    const nextStatus = placement.replacementCaseStatus || 'Not applicable'
    if (!CASE_STATUSES.has(nextStatus)) return resultError('Choose a supported replacement case status.')
    const recordChanged = !previous || !same(previous, placement)

    if (recordChanged && placement.status === 'Joined' && (!previous || previous.status !== 'Joined' || FROZEN_PLACEMENT_FIELDS.some((field) => !same(previous[field], placement[field])))) {
      const joinedError = validateJoinedPlacement(placement)
      if (joinedError) return resultError(joinedError)
    }

    if (previous && oldStatus !== 'Not applicable') {
      const frozenChanged = FROZEN_PLACEMENT_FIELDS.filter((field) => !same(previous[field], placement[field]))
      if (frozenChanged.length) return resultError('Candidate, client, requirement, joining date and guarantee terms are locked after a replacement case is opened.')
    }

    if (!previous && nextStatus !== 'Not applicable' && nextStatus !== 'Reported') {
      return resultError('A new replacement case must start in Reported status.')
    }
    if (oldStatus === 'Not applicable' && nextStatus !== 'Not applicable' && nextStatus !== 'Reported') {
      return resultError('A replacement case must start in Reported status.')
    }
    if (oldStatus !== 'Not applicable' && !TRANSITIONS[oldStatus]) return resultError('The existing replacement case has an unsupported status.')

    const statusChanged = oldStatus !== nextStatus
    const editableChanged = CASE_EDIT_FIELDS.some((field) => !same(previous?.[field], placement[field]))
    const nonStatusCaseData = ['replacementReason', 'requestedResolution', 'resolutionNotes', 'replacementNotes'].some((field) => String(placement[field] || '').trim() !== '')
    const caseTouched = statusChanged || (previous ? editableChanged : nonStatusCaseData)
    const existingCase = oldStatus !== 'Not applicable'

    if (existingCase && TERMINAL.has(oldStatus) && caseTouched) {
      return resultError('Resolved and Declined replacement cases are closed and cannot be changed.')
    }
    if (existingCase && !statusChanged && (!same(previous?.replacementReason, placement.replacementReason) || !same(previous?.requestedResolution, placement.requestedResolution) || !same(previous?.resolutionNotes, placement.resolutionNotes))) {
      return resultError('The original claim reason and requested resolution are immutable; add a case note instead.')
    }

    if (statusChanged && !TRANSITIONS[oldStatus]?.has(nextStatus)) {
      return resultError('Invalid replacement case transition from ' + oldStatus + ' to ' + nextStatus + '.')
    }

    if (nextStatus === 'Reported' && oldStatus === 'Not applicable') {
      const linkError = validatePlacementLinks(placement, {
        candidates: nextWorkspace.candidates || [],
        clients: nextWorkspace.clients || [],
        requirements: nextWorkspace.requirements || [],
      })
      if (linkError) return resultError(linkError)
      const joinedError = validateJoinedPlacement(placement)
      if (joinedError) return resultError(joinedError)
      if (!Number(placement.guaranteeDays) || !validDateOnly(placement.guaranteeUntil)) {
        return resultError('A positive replacement guarantee period is required before a claim can be opened.')
      }
      if (atDate < placement.joiningDate || atDate > placement.guaranteeUntil) {
        return resultError('The replacement guarantee is not active on the claim date.')
      }
      const reason = String(placement.replacementReason || '').trim()
      if (reason.length < 10 || reason.length > 1000) return resultError('Enter a replacement claim reason between 10 and 1,000 characters.')
      if (!RESOLUTIONS.has(placement.requestedResolution)) return resultError('Choose a supported requested replacement resolution.')
      if (String(placement.replacementNotes || '').trim() && (String(placement.replacementNotes).trim().length < 3 || String(placement.replacementNotes).length > 1000)) return resultError('Replacement case notes must contain 3 to 1,000 characters.')
    }

    if (existingCase && statusChanged && TERMINAL.has(nextStatus)) {
      if (!actor?.isOwner) return resultError('Only the workspace owner can resolve or decline a replacement claim.', 403)
      const resolutionNotes = String(placement.resolutionNotes || '').trim()
      if (resolutionNotes.length < 10 || resolutionNotes.length > 1000) {
        return resultError('Enter resolution notes between 10 and 1,000 characters before closing the case.')
      }
    }

    const oldNotes = String(previous?.replacementNotes || '')
    const newNotes = String(placement.replacementNotes || '')
    const noteChanged = oldNotes !== newNotes
    if (existingCase && noteChanged && !statusChanged) {
      if (TERMINAL.has(oldStatus)) return resultError('Closed replacement cases cannot receive new notes.')
      if (newNotes.trim().length < 3 || newNotes.length > 1000) return resultError('Replacement case notes must contain 3 to 1,000 characters.')
    }
    if (existingCase && !statusChanged && !noteChanged && editableChanged) {
      return resultError('Only a valid status transition or an appended case note can change a replacement case.')
    }

    if (caseTouched && (!actor?.id || !actor?.name)) return resultError('An authenticated workspace actor is required for replacement case changes.', 403)

    if (!caseTouched) {
      placement.replacementCaseStatus = oldStatus
      placement.replacementCaseId = previous?.replacementCaseId || null
      placement.replacementCaseHistory = Array.isArray(previous?.replacementCaseHistory) ? previous.replacementCaseHistory : []
      placement.replacementReportedAt = previous?.replacementReportedAt || ''
      placement.replacementOpenedAt = previous?.replacementOpenedAt || ''
      placement.replacementOpenedBy = previous?.replacementOpenedBy || null
      placement.replacementUpdatedAt = previous?.replacementUpdatedAt || ''
      placement.replacementUpdatedBy = previous?.replacementUpdatedBy || null
      placement.replacementClosedAt = previous?.replacementClosedAt || ''
      placement.replacementClosedBy = previous?.replacementClosedBy || null
      if (existingCase) {
        placement.replacementReason = previous.replacementReason || ''
        placement.requestedResolution = previous.requestedResolution || ''
        placement.resolutionNotes = previous.resolutionNotes || ''
        placement.replacementNotes = previous.replacementNotes || ''
      } else {
        placement.replacementReason = ''
        placement.requestedResolution = ''
        placement.resolutionNotes = ''
        placement.replacementNotes = ''
      }
      placements.push(placement)
      continue
    }

    if (nextStatus === 'Not applicable') return resultError('An opened replacement case cannot be reset to Not applicable.')

    let history = Array.isArray(previous?.replacementCaseHistory) ? [...previous.replacementCaseHistory] : []
    let caseId = previous?.replacementCaseId || null
    let reportedAt = previous?.replacementReportedAt || ''
    let openedAt = previous?.replacementOpenedAt || ''
    let openedBy = previous?.replacementOpenedBy || null
    let closedAt = previous?.replacementClosedAt || ''
    let closedBy = previous?.replacementClosedBy || null

    if (nextStatus === 'Reported' && oldStatus === 'Not applicable') {
      caseId = idFactory()
      reportedAt = atDate
      openedAt = at
      openedBy = actor?.id || null
      const nextHistory = appendHistory(history, {
        action: 'reported',
        fromStatus: 'Not applicable',
        toStatus: 'Reported',
        at,
        actorId: actor?.id || null,
        actorName: actor?.name || 'Workspace user',
        reason: String(placement.replacementReason).trim(),
        requestedResolution: placement.requestedResolution,
        note: newNotes.trim(),
      }, idFactory)
      if (!nextHistory) return resultError('Replacement case history has reached its 500-event limit.')
      history = nextHistory
    } else if (existingCase && statusChanged) {
      if (!caseId) caseId = idFactory()
      const nextHistory = appendHistory(history, {
        action: 'status_changed',
        fromStatus: oldStatus,
        toStatus: nextStatus,
        at,
        actorId: actor?.id || null,
        actorName: actor?.name || 'Workspace user',
        note: newNotes.trim() !== oldNotes.trim() ? newNotes.trim() : '',
        resolutionNotes: TERMINAL.has(nextStatus) ? String(placement.resolutionNotes || '').trim() : '',
      }, idFactory)
      if (!nextHistory) return resultError('Replacement case history has reached its 500-event limit.')
      history = nextHistory
    } else if (existingCase && noteChanged) {
      const nextHistory = appendHistory(history, {
        action: 'note_added',
        fromStatus: oldStatus,
        toStatus: oldStatus,
        at,
        actorId: actor?.id || null,
        actorName: actor?.name || 'Workspace user',
        note: newNotes.trim(),
      }, idFactory)
      if (!nextHistory) return resultError('Replacement case history has reached its 500-event limit.')
      history = nextHistory
    }

    if (existingCase && !caseId) caseId = idFactory()
    placement.replacementCaseId = caseId
    placement.replacementCaseHistory = history
    placement.replacementReportedAt = reportedAt || (previous?.replacementReportedAt || atDate)
    placement.replacementOpenedAt = openedAt || (previous?.replacementOpenedAt || '')
    placement.replacementOpenedBy = openedBy
    placement.replacementUpdatedAt = at
    placement.replacementUpdatedBy = actor?.id || null
    placement.replacementClosedAt = TERMINAL.has(nextStatus) ? atDate : ''
    placement.replacementClosedBy = TERMINAL.has(nextStatus) ? actor?.id || null : null
    if (existingCase) {
      placement.replacementReason = previous.replacementReason
      placement.requestedResolution = previous.requestedResolution
    }
    if (!TERMINAL.has(nextStatus)) placement.resolutionNotes = previous?.resolutionNotes || ''
    if (TERMINAL.has(nextStatus)) placement.resolutionNotes = String(placement.resolutionNotes || '').trim()

    if (caseId) {
      if (seenCaseIds.has(String(caseId))) return resultError('Duplicate replacement case IDs are not allowed.')
      seenCaseIds.add(String(caseId))
    }
    placements.push(placement)
  }

  const nextCaseIds = new Set()
  for (const placement of placements) {
    if (!placement.replacementCaseId) continue
    const caseId = String(placement.replacementCaseId)
    if (nextCaseIds.has(caseId)) return resultError('Duplicate replacement case IDs are not allowed.')
    nextCaseIds.add(caseId)
  }

  const nextIds = new Set(placements.map(idOf))
  for (const previous of previousRows) {
    if (nextIds.has(idOf(previous))) continue
    if ((previous?.replacementCaseStatus || 'Not applicable') !== 'Not applicable' || (previous?.replacementCaseHistory || []).length) {
      return resultError('A placement with replacement case history cannot be deleted.')
    }
  }

  const workspace = {
    ...nextWorkspace,
    workspaceData: {
      ...nextData,
      Placements: placements,
    },
  }
  return { ok: true, workspace }
}
