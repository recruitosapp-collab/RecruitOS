import { randomUUID } from 'node:crypto'

const DEFAULT_OFFER_DOCUMENTS = [
  'Offer letter',
  'Compensation details',
  'Joining date confirmation',
  'Identity proof',
  'Education documents',
  'Background verification',
  'Employment agreement',
]
const PLACEMENT_STATUSES = new Set(['Offer Draft', 'Offer Extended', 'Offer Accepted', 'Joined', 'Replacement', 'Cancelled'])
const REPLACEMENT_CASE_STATUSES = new Set(['Not applicable', 'Reported', 'Under review', 'Replacement in progress', 'Resolved', 'Declined'])
const PLACEMENT_TRANSITIONS = {
  'Offer Draft': new Set(['Offer Extended', 'Cancelled']),
  'Offer Extended': new Set(['Offer Accepted', 'Cancelled']),
  'Offer Accepted': new Set(['Joined', 'Cancelled']),
  Joined: new Set(['Replacement']),
  Replacement: new Set(),
  Cancelled: new Set(),
}
const REPLACEMENT_CASE_TRANSITIONS = {
  'Not applicable': new Set(['Reported']),
  Reported: new Set(['Under review', 'Declined']),
  'Under review': new Set(['Replacement in progress', 'Resolved', 'Declined']),
  'Replacement in progress': new Set(['Resolved', 'Declined']),
  Resolved: new Set(),
  Declined: new Set(),
}
const PLACEMENT_IMMUTABLE_FIELDS = ['recordCode', 'createdAt']
const JOINED_IMMUTABLE_FIELDS = [
  'candidateId', 'candidate', 'clientId', 'client', 'requirementId', 'role', 'recruiterId', 'vendorId',
  'offerAmount', 'offerDate', 'joiningDate', 'fee', 'guaranteeDays', 'guaranteeUntil',
]
const CLAIM_IMMUTABLE_FIELDS = ['replacementReportedAt', 'replacementReason', 'requestedResolution']

const rows = (value, label) => {
  if (value == null) return []
  if (!Array.isArray(value)) throw new Error(`${label} must be a list.`)
  return value
}
const idOf = (value) => value == null ? '' : String(value)
const changed = (before, after) => JSON.stringify(before ?? null) !== JSON.stringify(after ?? null)
const hasValue = (value) => value !== null && value !== undefined && value !== ''

function validDateOnly(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function addDays(dateOnly, days) {
  const date = new Date(`${dateOnly}T00:00:00.000Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

function validMoney(value) {
  if (!hasValue(value)) return true
  const amount = Number(value)
  return Number.isFinite(amount) && amount >= 0 && Math.abs(amount * 100 - Math.round(amount * 100)) < 0.000001
}

function findLinked(rowsValue, id, fallback, label) {
  if (id != null && String(id).trim()) {
    const match = rowsValue.find((item) => idOf(item?.id) === String(id))
    if (!match) return { error: `The linked ${label} could not be found in this workspace.` }
    return { value: match }
  }
  if (fallback) {
    const match = rowsValue.find((item) => String(item?.company || item?.name || '').trim().toLowerCase() === String(fallback).trim().toLowerCase())
    if (match) return { value: match }
  }
  return { value: null }
}

function validateLinkedRecords(placement, workspace, isNew) {
  const candidates = rows(workspace.candidates, 'Candidates')
  const clients = rows(workspace.clients, 'Clients')
  const requirements = rows(workspace.requirements, 'Requirements')
  const data = workspace.workspaceData || {}
  const recruiters = rows(data.Recruiters, 'Recruiters')
  const vendors = rows(data.Vendors, 'Vendors')

  const candidate = findLinked(candidates, placement.candidateId, placement.candidate, 'candidate')
  if (candidate.error || !candidate.value) return candidate.error || 'A placement must link to an existing candidate record.'
  if (placement.candidate && String(placement.candidate).trim().toLowerCase() !== String(candidate.value.name || '').trim().toLowerCase()) {
    return 'The placement candidate name must match its linked candidate record.'
  }
  if (isNew && !placement.candidateId) return 'A new placement must use the selected candidate record ID.'

  const client = findLinked(clients, placement.clientId, placement.client, 'client')
  if (client.error || !client.value) return client.error || 'A placement must link to an existing client record.'
  if (placement.client && String(placement.client).trim().toLowerCase() !== String(client.value.company || client.value.name || '').trim().toLowerCase()) {
    return 'The placement client must match its linked client record.'
  }
  if (isNew && !placement.clientId) return 'A new placement must use the selected client record ID.'

  if (placement.requirementId) {
    const requirement = findLinked(requirements, placement.requirementId, '', 'requirement')
    if (requirement.error || !requirement.value) return requirement.error || 'The linked requirement could not be found.'
    const requirementClientId = requirement.value.clientId
    const sameClient = requirementClientId
      ? String(requirementClientId) === String(client.value.id)
      : String(requirement.value.client || '').trim().toLowerCase() === String(client.value.company || client.value.name || '').trim().toLowerCase()
    if (!sameClient) return 'The placement requirement must belong to the selected client.'
  }
  if (placement.recruiterId) {
    const recruiter = findLinked(recruiters, placement.recruiterId, '', 'recruiter')
    if (recruiter.error) return recruiter.error
    if (placement.recruiter && String(placement.recruiter).trim().toLowerCase() !== String(recruiter.value.name || '').trim().toLowerCase()) {
      return 'The placement recruiter must match its linked recruiter record.'
    }
  }
  if (placement.vendorId) {
    const vendor = findLinked(vendors, placement.vendorId, '', 'vendor')
    if (vendor.error) return vendor.error
    if (placement.vendor && String(placement.vendor).trim().toLowerCase() !== String(vendor.value.name || '').trim().toLowerCase()) {
      return 'The placement vendor must match its linked vendor record.'
    }
  }
  return ''
}

function validatePlacementDates(placement, isJoiningTransition, requiresOfferDetails) {
  for (const field of ['offerDate', 'joiningDate', 'guaranteeUntil', 'replacementReportedAt', 'replacementClosedAt']) {
    if (hasValue(placement[field]) && !validDateOnly(placement[field])) return `Placement ${field} must be a valid calendar date.`
  }
  for (const field of ['offerAmount', 'fee']) {
    if (!validMoney(placement[field])) return `Placement ${field === 'offerAmount' ? 'offered salary' : 'placement fee'} must be a valid non-negative amount with no more than two decimal places.`
  }
  const days = Number(placement.guaranteeDays || 0)
  if (!Number.isInteger(days) || days < 0) return 'Replacement guarantee days must be a non-negative whole number.'
  if (placement.offerDate && placement.joiningDate && placement.offerDate > placement.joiningDate) return 'The offer date cannot be later than the joining date.'
  if (requiresOfferDetails) {
    if (!validDateOnly(placement.offerDate)) return 'An extended or accepted offer must include a valid offer date.'
    if (!Number.isFinite(Number(placement.offerAmount)) || Number(placement.offerAmount) <= 0) return 'An extended or accepted offer must include a positive offered salary.'
  }
  if (isJoiningTransition && !validDateOnly(placement.joiningDate)) return 'Confirm the joining date before marking a placement as Joined.'
  if (hasValue(placement.joiningDate) && days > 0) {
    const expectedEnd = addDays(placement.joiningDate, days)
    if (hasValue(placement.guaranteeUntil) && placement.guaranteeUntil !== expectedEnd) return 'The replacement guarantee end date must match the joining date plus the configured guarantee days.'
    if (isJoiningTransition && !hasValue(placement.guaranteeUntil)) return 'Set the replacement guarantee end date before confirming the placement.'
  } else if (hasValue(placement.guaranteeUntil)) {
    return 'A replacement guarantee end date requires both a joining date and a positive guarantee period.'
  }
  return ''
}

function validateReplacementCase(placement, previous, isNew) {
  const previousStatus = previous?.replacementCaseStatus || 'Not applicable'
  const nextStatus = placement.replacementCaseStatus || 'Not applicable'
  if (!REPLACEMENT_CASE_STATUSES.has(nextStatus)) return 'Choose a valid replacement case status.'
  if (String(placement.replacementReason || '').length > 1000) return 'Replacement claim reasons must be 1,000 characters or fewer.'
  if (String(placement.replacementNotes || '').length > 1000 || String(placement.resolutionNotes || '').length > 1000) return 'Replacement case notes must be 1,000 characters or fewer.'
  const caseChanged = previousStatus !== nextStatus
  const caseDetailsChanged = CLAIM_IMMUTABLE_FIELDS.some((field) => changed(previous?.[field], placement[field]))
  const closureChanged = hasValue(previous?.replacementClosedAt) !== hasValue(placement.replacementClosedAt)
    || (hasValue(previous?.replacementClosedAt) && changed(previous.replacementClosedAt, placement.replacementClosedAt))
  if (!caseChanged && !caseDetailsChanged && !closureChanged) return ''

  if (isNew && nextStatus !== 'Not applicable') return 'A new placement cannot start with an active replacement case.'
  if (caseChanged && !REPLACEMENT_CASE_TRANSITIONS[previousStatus]?.has(nextStatus)) {
    return 'Replacement cases must move Not applicable → Reported → Under review → Replacement in progress → Resolved or Declined.'
  }
  if (previousStatus !== 'Not applicable' && caseDetailsChanged) {
    return 'The original replacement report date, reason and requested resolution cannot be rewritten after a claim is reported.'
  }
  if (previousStatus !== 'Not applicable' && closureChanged
    && !(['Resolved', 'Declined'].includes(nextStatus) && !hasValue(previous?.replacementClosedAt) && validDateOnly(placement.replacementClosedAt))) {
    return 'A replacement case closure date cannot be changed after it is recorded.'
  }
  if (nextStatus === 'Not applicable') {
    if (hasValue(placement.replacementReportedAt) || hasValue(placement.replacementClosedAt) || String(placement.replacementReason || '').trim() || hasValue(placement.requestedResolution)) {
      return 'A placement without a replacement case cannot carry replacement claim metadata.'
    }
    return ''
  }

  const reportedAt = placement.replacementReportedAt
  if (!validDateOnly(reportedAt)) return 'A replacement claim must include a valid report date.'
  if (!String(placement.replacementReason || '').trim()) return 'Add the reason for the replacement claim.'
  if (!['Replacement candidate', 'Fee credit', 'Other'].includes(placement.requestedResolution)) return 'Choose a valid requested replacement resolution.'
  if (!validDateOnly(placement.joiningDate) || !validDateOnly(placement.guaranteeUntil) || Number(placement.guaranteeDays) <= 0) {
    return 'A replacement claim requires a joined placement with an active guarantee period.'
  }
  if (reportedAt < placement.joiningDate || reportedAt > placement.guaranteeUntil) return 'The replacement claim must be reported within the placement guarantee period.'
  if (placement.status !== 'Joined' && placement.status !== 'Replacement') return 'A replacement claim can only be opened against a joined placement.'
  if (placement.status === 'Replacement' && !['Reported', 'Under review', 'Replacement in progress', 'Resolved', 'Declined'].includes(nextStatus)) {
    return 'A placement can only be marked Replacement while an eligible replacement case is active or resolved.'
  }

  if (['Resolved', 'Declined'].includes(nextStatus)) {
    if (!validDateOnly(placement.replacementClosedAt) || placement.replacementClosedAt < reportedAt) return 'A resolved or declined replacement case needs a valid closure date on or after the report date.'
  } else if (hasValue(placement.replacementClosedAt)) {
    return 'An open replacement case cannot have a closure date.'
  }
  return ''
}


function validTimestamp(value) {
  if (typeof value !== 'string' || !value.trim()) return false
  const parsed = new Date(value)
  return Number.isFinite(parsed.getTime()) && parsed.toISOString() === value
}

function previousChecklistItem(previousItems, entry) {
  const id = typeof entry === 'object' && entry ? idOf(entry.id) : ''
  const label = String(typeof entry === 'string' ? entry : entry?.label || '').trim().toLowerCase()
  return (id && previousItems.find((item) => idOf(item?.id) === id))
    || (label && previousItems.find((item) => String(item?.label || item || '').trim().toLowerCase() === label))
    || null
}

function checklistEquivalent(previousItems, nextItems) {
  if (!Array.isArray(previousItems) || !Array.isArray(nextItems) || previousItems.length !== nextItems.length) return false
  return previousItems.every((old, index) => {
    const next = nextItems[index]
    if (!next || typeof next !== 'object' || Array.isArray(next)) return false
    const oldLabel = String(typeof old === 'string' ? old : old?.label || '').trim()
    const oldRequired = typeof old?.required === 'boolean' ? old.required : true
    const oldDone = typeof old?.done === 'boolean' ? old.done : false
    if (old?.id && String(old.id) !== String(next.id)) return false
    return oldLabel === String(next.label || '').trim()
      && oldRequired === next.required
      && oldDone === next.done
      && String(old?.completedAt || '') === String(next.completedAt || '')
      && String(old?.completedBy || '') === String(next.completedBy || '')
  })
}

/**
 * Normalize legacy checklist rows and stamp completion metadata on the server.
 * The browser may request a done/undone toggle, but it cannot choose the actor,
 * completion timestamp, or a previously assigned checklist item ID.
 */
export function applyPlacementChecklistAudit(nextWorkspace, previousWorkspace = null, actor = null, at = new Date().toISOString()) {
  if (!nextWorkspace || typeof nextWorkspace !== 'object') return nextWorkspace
  const nextData = nextWorkspace.workspaceData || {}
  if (!Array.isArray(nextData.Placements)) return nextWorkspace
  const previousPlacements = Array.isArray(previousWorkspace?.workspaceData?.Placements)
    ? previousWorkspace.workspaceData.Placements
    : []
  const previousById = new Map(previousPlacements.map((item) => [idOf(item?.id), item]))
  const actorId = String(actor?.id || actor?.userId || 'authenticated-user')

  const Placements = nextData.Placements.map((placement) => {
    if (!placement || typeof placement !== 'object' || Array.isArray(placement)) return placement
    const previous = previousById.get(idOf(placement.id)) || null
    let raw = placement.offerChecklist
    if (raw == null && previous && previous.offerChecklist == null) return placement
    if (raw == null && previous && Array.isArray(previous.offerChecklist)) raw = previous.offerChecklist
    if (typeof raw === 'string') raw = raw.split(',').map((label) => label.trim()).filter(Boolean)
    if (raw == null) raw = []
    if (!Array.isArray(raw)) return placement
    if (!previous && placement.status === 'Offer Draft' && raw.length === 0) raw = DEFAULT_OFFER_DOCUMENTS

    const previousItems = Array.isArray(previous?.offerChecklist)
      ? previous.offerChecklist
      : (typeof previous?.offerChecklist === 'string' ? previous.offerChecklist.split(',').map((label) => label.trim()).filter(Boolean) : [])
    const offerChecklist = raw.map((entry) => {
      if (typeof entry !== 'string' && (!entry || typeof entry !== 'object' || Array.isArray(entry))) return entry
      const old = previousChecklistItem(previousItems, entry)
      const label = typeof entry === 'string' ? entry.trim() : (typeof entry.label === 'string' ? entry.label.trim() : entry.label)
      const requestedDone = typeof entry === 'object' && Object.hasOwn(entry, 'done')
        ? entry.done
        : Boolean(old?.done)
      const required = typeof entry === 'object' && Object.hasOwn(entry, 'required')
        ? entry.required
        : (typeof old?.required === 'boolean' ? old.required : true)
      let completedAt = ''
      let completedBy = ''
      if (requestedDone) {
        if (old?.done) {
          completedAt = validTimestamp(old.completedAt)
            ? old.completedAt
            : (validTimestamp(previous?.updatedAt) ? previous.updatedAt : (validTimestamp(previous?.createdAt) ? previous.createdAt : at))
          completedBy = String(old.completedBy || 'legacy-record')
        } else if (old) {
          completedAt = at
          completedBy = actorId
        }
      }
      return {
        ...(typeof entry === 'object' ? entry : {}),
        id: old?.id ? String(old.id) : randomUUID(),
        label,
        required,
        done: requestedDone,
        completedAt,
        completedBy,
      }
    })

    const unchanged = previous && placement.status === previous.status && checklistEquivalent(previousItems, offerChecklist)
    if (unchanged) return { ...placement, offerChecklist: previous.offerChecklist }
    const checklistChanged = !previous || !checklistEquivalent(previousItems, offerChecklist)
    return {
      ...placement,
      offerChecklist,
      ...(checklistChanged ? { updatedAt: at, updatedBy: actorId } : {}),
    }
  })

  return { ...nextWorkspace, workspaceData: { ...nextData, Placements } }
}

function validateOfferChecklist(placement, previous, isNew, joiningTransition, bootstrapImport) {
  const checklist = placement.offerChecklist
  if (checklist == null) {
    if ((isNew && !bootstrapImport) || joiningTransition) return 'A placement needs an offer-document checklist before it can proceed.'
    return ''
  }
  if (!Array.isArray(checklist)) return 'Offer documents must be stored as a checklist.'
  if (checklist.length > 30) return 'A placement can contain no more than 30 offer-document checklist items.'
  if (isNew && !bootstrapImport && checklist.length === 0) return 'A new placement must include at least one required offer document.'
  const previousItems = Array.isArray(previous?.offerChecklist)
    ? previous.offerChecklist
    : (typeof previous?.offerChecklist === 'string' ? previous.offerChecklist.split(',').map((label) => label.trim()).filter(Boolean) : [])
  if (previous && !joiningTransition && JSON.stringify(previous.offerChecklist ?? null) === JSON.stringify(checklist ?? null)) return ''
  if (previous && !joiningTransition && checklistEquivalent(previousItems, checklist)) return ''
  const seenIds = new Set()
  const seenLabels = new Set()
  const matchedPrevious = new Set()

  for (const item of checklist) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return 'Each offer-document checklist item must be a structured record.'
    const id = String(item.id || '').trim()
    const label = typeof item.label === 'string' ? item.label.trim() : ''
    if (!id || id.length > 100) return 'Every offer-document checklist item needs a valid stable ID.'
    if (typeof item.label !== 'string' || !label || label.length > 120) return 'Offer-document labels must contain 1–120 characters.'
    if (typeof item.required !== 'boolean' || typeof item.done !== 'boolean') return 'Offer-document required and completion flags must be boolean values.'
    if (seenIds.has(id)) return 'Offer-document checklist IDs must be unique within a placement.'
    const labelKey = label.toLocaleLowerCase()
    if (seenLabels.has(labelKey)) return 'Offer-document labels must be unique within a placement.'
    seenIds.add(id)
    seenLabels.add(labelKey)

    const old = previousChecklistItem(previousItems, item)
    if (old) matchedPrevious.add(old)
    if (item.done) {
      if (!validTimestamp(item.completedAt) || typeof item.completedBy !== 'string' || !item.completedBy.trim()) {
        return 'Completed offer documents need a server-recorded completion time and actor.'
      }
      if (!old) return 'New offer-document checklist items cannot be marked complete before they are saved.'
    } else if (item.completedAt || item.completedBy) {
      return 'Incomplete offer documents cannot retain completion metadata.'
    }

    if (old) {
      const oldLabel = String(typeof old === 'string' ? old : old.label || '').trim()
      const oldRequired = typeof old.required === 'boolean' ? old.required : true
      if (old.done && item.done && (item.completedAt !== old.completedAt && validTimestamp(old.completedAt) || item.completedBy !== old.completedBy && old.completedBy)) {
        return 'Offer-document completion metadata is server-managed and cannot be rewritten.'
      }
      if (old.done && (label !== oldLabel || item.required !== oldRequired)) {
        return 'Completed offer-document labels and required flags cannot be changed.'
      }
      if (old.done && !item.done && ['Joined', 'Replacement'].includes(previous?.status)) {
        return 'Completed offer documents cannot be reopened after joining is confirmed.'
      }
      if (previous?.status !== 'Offer Draft' && (label !== oldLabel || item.required !== oldRequired)) {
        return 'Offer-document labels and required flags are locked after an offer is extended.'
      }
      if (['Joined', 'Replacement'].includes(previous?.status) && item.done !== Boolean(old.done)) {
        return 'Offer-document completion cannot change after joining is confirmed.'
      }
    } else if (previous && previous.status !== 'Offer Draft') {
      return 'New offer documents cannot be added after an offer is extended.'
    }
  }

  if (previous && previous.status !== 'Offer Draft') {
    for (const old of previousItems) {
      if (!matchedPrevious.has(old)) return 'Offer-document checklist items cannot be removed after an offer is extended.'
    }
  } else {
    for (const old of previousItems) {
      if (old?.done && !matchedPrevious.has(old)) return 'A completed offer document cannot be removed from the checklist.'
    }
  }

  if (joiningTransition && !bootstrapImport) {
    const requiredItems = checklist.filter((item) => item.required)
    if (!requiredItems.length) return 'At least one required offer document must be configured before joining.'
    if (requiredItems.some((item) => !item.done)) return 'Complete every required offer document before confirming the placement as Joined.'
  }
  return ''
}

function isEmptyWorkspace(workspace) {
  if (!workspace) return true
  const topLevel = ['clients', 'requirements', 'candidates', 'interviews']
  if (!topLevel.every((key) => !Array.isArray(workspace[key]) || workspace[key].length === 0)) return false
  return Object.values(workspace.workspaceData || {}).every((value) => !Array.isArray(value) || value.length === 0)
}

export function validatePlacementWorkspace(nextWorkspace, previousWorkspace = null, actor = null) {
  try {
    const nextData = nextWorkspace?.workspaceData || {}
    const previousData = previousWorkspace?.workspaceData || {}
    const placements = rows(nextData.Placements, 'Placements')
    const previousPlacements = rows(previousData.Placements, 'Previous placements')
    const previousById = new Map(previousPlacements.map((item) => [idOf(item?.id), item]))
    const bootstrapImport = Boolean(actor?.isOwner && isEmptyWorkspace(previousWorkspace))
    const seenIds = new Set()
    const nextIds = new Set()

    for (const placement of placements) {
      if (!placement || typeof placement !== 'object' || Array.isArray(placement)) return 'A placement record is invalid.'
      const id = idOf(placement.id).trim()
      if (!id) return 'Every placement must have a unique record ID.'
      if (seenIds.has(id)) return 'Placement record IDs must be unique within the workspace.'
      seenIds.add(id)
      nextIds.add(id)

      const previous = previousById.get(id)
      const isNew = !previous
      const enforceCreationRules = isNew && !bootstrapImport
      if (previous && !changed(previous, placement)) continue

      const recordCode = String(placement.recordCode || '').trim()
      if (enforceCreationRules && !recordCode) return 'A new placement must have a generated placement record code.'
      if (recordCode && (!previous || changed(previous.recordCode, placement.recordCode))) {
        const duplicateCode = placements.some((item) => idOf(item?.id) !== id && String(item?.recordCode || '').trim().toLowerCase() === recordCode.toLowerCase())
        if (duplicateCode) return 'Placement record codes must be unique within the workspace.'
      }
      if (previous) {
        for (const field of PLACEMENT_IMMUTABLE_FIELDS) {
          if (hasValue(previous[field]) && changed(previous[field], placement[field])) return `Placement ${field} cannot be changed after creation.`
        }
      }
      if (typeof placement.candidate !== 'string' || !placement.candidate.trim()) return 'A placement must include a candidate.'
      if (typeof placement.role !== 'string' || !placement.role.trim()) return 'A placement must include a position.'
      if (typeof placement.client !== 'string' || !placement.client.trim()) return 'A placement must include a client.'
      if (!PLACEMENT_STATUSES.has(placement.status)) return 'Choose a valid placement status.'

      const linkError = validateLinkedRecords(placement, nextWorkspace, enforceCreationRules)
      if (linkError) return linkError

      const joiningTransition = !bootstrapImport && placement.status === 'Joined' && (!previous || previous.status !== 'Joined')
      const offerTransition = !bootstrapImport && ['Offer Extended', 'Offer Accepted'].includes(placement.status) && (!previous || previous.status !== placement.status)
      const dateError = validatePlacementDates(placement, joiningTransition, joiningTransition || offerTransition)
      if (dateError) return dateError

      if (enforceCreationRules && placement.status !== 'Offer Draft') return 'New placements must start at Offer Draft and progress through the offer workflow.'
      if (!bootstrapImport && previous && previous.status !== placement.status && !PLACEMENT_TRANSITIONS[previous.status]?.has(placement.status)) {
        return 'Placements must move Offer Draft → Offer Extended → Offer Accepted → Joined; cancellation is allowed before joining.'
      }
      if (previous && ['Joined', 'Replacement'].includes(previous.status) && ['Joined', 'Replacement'].includes(placement.status)) {
        for (const field of JOINED_IMMUTABLE_FIELDS) {
          if (hasValue(previous[field]) && changed(previous[field], placement[field])) return `Joined placement ${field} cannot be changed after joining is confirmed.`
        }
      }

      const checklistError = validateOfferChecklist(placement, previous, enforceCreationRules, joiningTransition, bootstrapImport)
      if (checklistError) return checklistError

      const caseError = validateReplacementCase(placement, previous, enforceCreationRules)
      if (caseError) return caseError
      if (placement.status === 'Replacement' && placement.replacementCaseStatus === 'Not applicable') {
        return 'A placement cannot enter Replacement status without a recorded replacement case.'
      }
    }
    for (const previous of previousPlacements) {
      if (['Joined', 'Replacement'].includes(previous?.status) && !nextIds.has(idOf(previous.id))) {
        return 'Joined placements and their replacement history cannot be deleted.'
      }
    }
    return ''
  } catch (error) {
    return error?.message || 'Placement data is invalid.'
  }
}
