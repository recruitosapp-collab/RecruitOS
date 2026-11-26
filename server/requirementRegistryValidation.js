const STATUSES = new Set(['Active','Open','In Progress','Candidates Submitted','Interview','Offer','On Hold','Filled','Closed','Cancelled'])
const PRIORITIES = new Set(['High','Medium','Low'])
const TERMINAL = new Set(['Filled','Closed','Cancelled'])
const TRANSITIONS = {
  Active: new Set(['Active','In Progress','Candidates Submitted','Interview','Offer','On Hold','Filled','Closed','Cancelled']),
  Open: new Set(['Open','Active','In Progress','Candidates Submitted','Interview','Offer','On Hold','Filled','Closed','Cancelled']),
  'In Progress': new Set(['In Progress','Candidates Submitted','Interview','Offer','On Hold','Filled','Closed','Cancelled']),
  'Candidates Submitted': new Set(['Candidates Submitted','Interview','Offer','On Hold','Filled','Closed','Cancelled']),
  Interview: new Set(['Interview','Offer','On Hold','Filled','Closed','Cancelled']),
  Offer: new Set(['Offer','On Hold','Filled','Closed','Cancelled']),
  'On Hold': new Set(['On Hold','Active','Open','In Progress','Candidates Submitted','Interview','Offer','Filled','Closed','Cancelled']),
  Filled: new Set(['Filled']), Closed: new Set(['Closed']), Cancelled: new Set(['Cancelled']),
}
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const text = value => value == null ? '' : String(value).trim()
const idOf = value => value == null ? '' : String(value).trim()
const validDate = value => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [y,m,d] = value.split('-').map(Number)
  const date = new Date(Date.UTC(y,m-1,d))
  return date.getUTCFullYear() === y && date.getUTCMonth() === m-1 && date.getUTCDate() === d
}
const validMoney = value => value === '' || value == null || (Number.isFinite(Number(value)) && Number(value) >= 0 && Number(value) <= 1e12 && Math.abs(Number(value)*100-Math.round(Number(value)*100)) < 1e-7)
const validExperience = value => value === '' || value == null || (Number.isFinite(Number(value)) && Number(value) >= 0 && Number(value) <= 60 && Math.abs(Number(value)*100-Math.round(Number(value)*100)) < 1e-7)
const normalizeSkills = value => Array.isArray(value) ? value.map(text).filter(Boolean) : typeof value === 'string' ? value.split(',').map(text).filter(Boolean) : value
function businessSnapshot(record) {
  const copy = { ...record }
  for (const key of ['createdAt','createdBy','updatedAt','updatedBy']) delete copy[key]
  return JSON.stringify(copy)
}

/** Server-stamp requirement attribution; preserve historical client and agreement snapshots. */
export function applyRequirementAudit(nextWorkspace, previousWorkspace, actor, { at = new Date().toISOString() } = {}) {
  if (!isRecord(nextWorkspace)) return nextWorkspace
  if (nextWorkspace.requirements == null) nextWorkspace = { ...nextWorkspace, requirements: [] }
  if (!Array.isArray(nextWorkspace.requirements)) return nextWorkspace
  const previousRows = Array.isArray(previousWorkspace?.requirements) ? previousWorkspace.requirements : []
  const previousById = new Map(previousRows.map(row => [idOf(row?.id), row]))
  const clientsById = new Map((Array.isArray(nextWorkspace.clients) ? nextWorkspace.clients : []).map(row => [idOf(row?.id), row]))
  const actorId = text(actor?.id) || 'system'
  const requirements = nextWorkspace.requirements.map((input, index) => {
    if (!isRecord(input)) return input
    const id = idOf(input.id)
    const previous = (id ? previousById.get(id) : previousRows[index]) || null
    const normalizedSkills = normalizeSkills(input.skills)
    const record = { ...input }
    if (previous) {
      record.skills = JSON.stringify(normalizedSkills) === JSON.stringify(normalizeSkills(previous.skills)) ? previous.skills : normalizedSkills
      if (Object.prototype.hasOwnProperty.call(previous, 'client')) record.client = previous.client
      else delete record.client
      if (text(previous.createdAt)) record.createdAt = previous.createdAt; else delete record.createdAt
      if (text(previous.createdBy)) record.createdBy = previous.createdBy; else delete record.createdBy
      if (businessSnapshot(previous) === businessSnapshot(record)) {
        if (text(previous.updatedAt)) record.updatedAt = previous.updatedAt; else delete record.updatedAt
        if (text(previous.updatedBy)) record.updatedBy = previous.updatedBy; else delete record.updatedBy
      } else {
        // Do not invent a creation time for legacy rows. The relational projection
        // records legacy-import metadata once; the workspace snapshot stays honest.
        record.updatedAt = at
        record.updatedBy = actorId
      }
      return record
    }
    record.skills = normalizedSkills
    record.client = text(clientsById.get(idOf(record.clientId))?.company) || text(record.client)
    record.currency = text(record.currency || record.agreementSnapshot?.currency || 'INR').toUpperCase()
    record.createdAt = at
    record.createdBy = actorId
    record.updatedAt = at
    record.updatedBy = actorId
    return record
  })
  return { ...nextWorkspace, requirements }
}

/** Validate the full requirement register before workspace or relational persistence. */
export function validateRequirementWorkspace(nextWorkspace, previousWorkspace = null) {
  const rows = nextWorkspace?.requirements == null ? [] : Array.isArray(nextWorkspace.requirements) ? nextWorkspace.requirements : null
  const clients = Array.isArray(nextWorkspace?.clients) ? nextWorkspace.clients : []
  const agreements = Array.isArray(nextWorkspace?.workspaceData?.Agreements) ? nextWorkspace.workspaceData.Agreements : []
  const recruiters = Array.isArray(nextWorkspace?.workspaceData?.Recruiters) ? nextWorkspace.workspaceData.Recruiters : []
  if (!rows) return 'Requirement records must be an array.'
  if (rows.length > 10000 || clients.length > 10000 || agreements.length > 10000) return 'Requirement or linked registers exceed the 10,000-record limit.'
  const clientById = new Map(clients.map(row => [idOf(row?.id), row]))
  const agreementById = new Map(agreements.map(row => [idOf(row?.id), row]))
  const recruiterIds = new Set(recruiters.map(row => idOf(row?.id)))
  const previousRows = Array.isArray(previousWorkspace?.requirements) ? previousWorkspace.requirements : []
  const previousById = new Map(previousRows.map(row => [idOf(row?.id), row]))
  if (previousRows.some(row => !idOf(row?.id)) && rows.length !== previousRows.length) return 'Legacy requirement rows without stable IDs must be reconciled before adding or removing requirements.'
  const ids = new Set()
  const codes = new Set()
  for (const [rowIndex, row] of rows.entries()) {
    if (!isRecord(row)) return 'Each requirement must be an object.'
    const id = idOf(row.id)
    const previous = (id ? previousById.get(id) : previousRows[rowIndex]) || null
    const changed = !previous || businessSnapshot(previous) !== businessSnapshot(row)
    const code = text(row.recordCode)
    const clientId = idOf(row.clientId)
    const client = clientById.get(clientId)
    const status = text(row.status || 'Active')
    const priority = text(row.priority || 'Medium')
    const agreementId = idOf(row.agreementId)
    const previousAgreementId = idOf(previous?.agreementId)
    const agreement = agreementId ? agreementById.get(agreementId) : null
    if (previous && !changed) {
      ids.add(id)
      if (code) codes.add(code.toLowerCase())
      continue
    }
    if (!id || id.length > 120 || ids.has(id)) return 'Requirement IDs must be present, valid and unique.'
    ids.add(id)
    if (!text(row.role || row.title) || text(row.role || row.title).length > 160) return 'Requirement position title is required and must not exceed 160 characters.'
    if (!clientId || !client) return 'Every requirement must reference an existing tenant client by stable Client ID.'
    if (previous && idOf(previous.clientId) && idOf(previous.clientId) !== clientId) return 'A requirement cannot be reassigned to another client.'
    if (!previous && (!code || code.length > 120)) return 'New requirements require a stable requirement code of at most 120 characters.'
    if (code) {
      if (code.length > 120 || codes.has(code.toLowerCase())) return 'Requirement codes must be unique within the agency and must not exceed 120 characters.'
      codes.add(code.toLowerCase())
    }
    if (previous && text(previous.recordCode) !== code) return 'A requirement code cannot be changed after creation.'
    if (!STATUSES.has(status)) return 'Requirement status is invalid.'
    if (!PRIORITIES.has(priority)) return 'Requirement priority must be High, Medium or Low.'
    if (!previous && status !== 'Active') return 'New requirements must start in Active status.'
    if (previous) {
      const from = text(previous.status || 'Active')
      if (TERMINAL.has(from) && status !== from) return 'Filled, Closed and Cancelled requirements cannot be reopened.'
      if (from !== status && !TRANSITIONS[from]?.has(status)) return 'Requirement status transition is not permitted.'
    }
    const openings = Number(row.openings ?? 1)
    if (!Number.isInteger(openings) || openings < 1 || openings > 10000) return 'Requirement openings must be a whole number between 1 and 10,000.'
    if (!validExperience(row.minExperience) || !validExperience(row.maxExperience)) return 'Experience bounds must be between 0 and 60 years with at most two decimal places.'
    if (Number(row.maxExperience || 0) > 0 && Number(row.minExperience || 0) > Number(row.maxExperience)) return 'Maximum experience cannot be below minimum experience.'
    if (!validMoney(row.salaryMin) || !validMoney(row.salaryMax)) return 'Salary bounds must be non-negative and limited to two decimal places.'
    if (Number(row.salaryMax || 0) > 0 && Number(row.salaryMin || 0) > Number(row.salaryMax)) return 'Maximum salary cannot be below minimum salary.'
    if (!Number.isInteger(Number(row.tatDays || 0)) || Number(row.tatDays || 0) < 0 || Number(row.tatDays || 0) > 3650) return 'Requirement TAT must be a whole number between 0 and 3,650 days.'
    if (row.dueDate && !validDate(text(row.dueDate))) return 'Requirement target date must be a valid calendar date.'
    if (text(row.location).length > 200 || text(row.description).length > 50000 || text(row.billingTerms).length > 500) return 'Requirement location, description or billing terms exceed the supported length.'
    if (!Array.isArray(row.skills) || row.skills.length > 100 || row.skills.some(skill => !text(skill) || text(skill).length > 80)) return 'Requirement skills must contain at most 100 non-empty values of 80 characters each.'
    const skillKeys = row.skills.map(skill => text(skill).toLowerCase())
    if (new Set(skillKeys).size !== skillKeys.length) return 'Requirement skills cannot contain duplicates.'
    const currency = text(row.currency || row.agreementSnapshot?.currency || 'INR').toUpperCase()
    if (!/^[A-Z]{3}$/.test(currency)) return 'Requirement currency must be a three-letter ISO currency code.'
    if (text(row.recruiter).length > 160 || text(row.accountManager).length > 160 || text(row.client).length > 200 || text(row.agreementName).length > 200) return 'Requirement assignment or client/agreement snapshot exceeds the supported length.'
    for (const [field,label] of [['recruiterId','Recruiter'],['accountManagerId','Account manager']]) {
      const linkedId = idOf(row[field])
      if (linkedId && !recruiterIds.has(linkedId)) return label + ' must resolve to a recruiter record in this tenant.'
    }
    if (!agreementId) {
      if (previousAgreementId) return 'A requirement linked to an agreement cannot silently remove that agreement reference.'
      if (row.agreementVersion != null || row.agreementSnapshot != null || row.agreementLinkedAt || row.agreementLinkedById || text(row.agreementName)) return 'An unlinked requirement cannot carry agreement linkage metadata.'
    } else {
      if (!agreement) return 'A requirement references an agreement that is not in the tenant agreement register.'
      if (idOf(agreement.clientId) !== clientId) return 'A requirement and its agreement must reference the same tenant client ID.'
      if (previousAgreementId && previousAgreementId !== agreementId) return 'A requirement agreement link is immutable after it is established; create a new requirement for a different contract.'
      const version = Number(row.agreementVersion)
      if (!Number.isInteger(version) || version < 1 || !isRecord(row.agreementSnapshot)) return 'An agreement-linked requirement requires an immutable version number and terms snapshot; reconcile legacy links before editing.'
      if (previous && previousAgreementId === agreementId) {
        if (Number(previous.agreementVersion) !== version || JSON.stringify(previous.agreementSnapshot) !== JSON.stringify(row.agreementSnapshot)) return 'An existing requirement agreement version and terms snapshot are immutable.'
        if (!text(previous.agreementLinkedAt) || !text(previous.agreementLinkedById)) return 'Legacy agreement-linked requirements need verified link attribution before they can be projected.'
      } else if (agreement.status !== 'Active') return 'New requirements can only link to an Active, approved client agreement.'
      if (agreement.versions != null && !Array.isArray(agreement.versions)) return 'The tenant agreement version history is invalid.'
      const agreementVersions = Array.isArray(agreement.versions) ? agreement.versions : []
      const versionExists = agreementVersions.length === 0 ? version === 1 : agreementVersions.some(entry => Number(entry?.version) === version)
      if (!versionExists) return 'The captured agreement version does not exist in the tenant agreement register.'
      if (text(row.agreementSnapshot.currency || 'INR').toUpperCase() !== currency) return 'Requirement currency must match its captured agreement version.'
      if (!previousAgreementId && (!text(row.agreementLinkedAt) || !text(row.agreementLinkedById))) return 'The server must stamp agreement link time and actor before saving the requirement.'
      if (text(row.billingTerms) !== text(row.agreementSnapshot.paymentTerms)) return 'Requirement billing terms must match the captured agreement version.'
    }
  }
  for (const previous of previousRows) if (!ids.has(idOf(previous?.id))) return 'Requirement records cannot be deleted; close or cancel the requirement and preserve their history.'
  return ''
}
