import { userCanApproveAgreements } from './agreementPermissions.js'

const AGREEMENT_STATUSES = new Set(['Draft', 'Pending', 'Active', 'Expired'])
const AGREEMENT_TYPES = new Set(['MSA', 'NDA', 'SOW', 'Retainer', 'Contingency', 'Contract Staffing', 'Other'])
const FEE_MODELS = new Set(['Contingency percentage', 'Fixed fee per placement', 'Retained search', 'Contract staffing', 'Custom'])
const STAFFING_UNITS = new Set(['Days', 'Hours', 'Months'])

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}
function text(value) {
  return value == null ? '' : String(value).trim()
}
function validDateOnly(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}
function validMoney(value, { positive = false } = {}) {
  if (value === '' || value === null || value === undefined) return !positive
  const amount = Number(value)
  return Number.isFinite(amount) && amount >= 0 && amount <= 1_000_000_000_000
    && Math.abs(amount * 100 - Math.round(amount * 100)) < 1e-7 && (!positive || amount > 0)
}
function validRate(value, { positive = false } = {}) {
  if (value === '' || value === null || value === undefined) return !positive
  const rate = Number(value)
  return Number.isFinite(rate) && rate >= 0 && rate <= 100
    && Math.abs(rate * 100 - Math.round(rate * 100)) < 1e-7 && (!positive || rate > 0)
}
function idOf(value) {
  return value == null ? '' : String(value).trim()
}
function terms(record) {
  return {
    agreement: text(record.agreement),
    client: text(record.client),
    clientId: idOf(record.clientId),
    clientAddress: text(record.clientAddress),
    clientGstin: text(record.clientGstin),
    type: text(record.type),
    feeModel: text(record.feeModel),
    feeRate: Number(record.feeRate) || 0,
    fixedFee: Number(record.fixedFee) || 0,
    retainerAmount: Number(record.retainerAmount) || 0,
    shortlistAmount: Number(record.shortlistAmount) || 0,
    completionAmount: Number(record.completionAmount) || 0,
    staffingRate: Number(record.staffingRate) || 0,
    staffingUnit: text(record.staffingUnit),
    paymentTerms: text(record.paymentTerms),
    replacementDays: Number(record.replacementDays) || 0,
    noticePeriod: text(record.noticePeriod),
    startDate: text(record.startDate),
    endDate: text(record.endDate),
    value: Number(record.value) || 0,
    currency: text(record.currency || 'INR').toUpperCase(),
    status: text(record.status || 'Draft'),
  }
}
export function agreementTermsSnapshot(record) {
  return terms(record)
}

function materialTerms(record) {
  const snapshot = terms(record)
  delete snapshot.status
  return JSON.stringify(snapshot)
}
function same(left, right) {
  return JSON.stringify(left) === JSON.stringify(right)
}
function businessRecordSnapshot(record) {
  const copy = { ...record }
  for (const key of ['createdAt', 'createdBy', 'updatedAt', 'updatedBy', 'approvedAt', 'approvedBy', 'approvedById', 'approvalHistory', 'versions']) delete copy[key]
  return JSON.stringify(copy)
}
function approvalHistory(record) {
  return Array.isArray(record?.approvalHistory) ? record.approvalHistory : []
}
function versions(record) {
  return Array.isArray(record?.versions) ? record.versions : []
}

export function validateAgreementWorkspace(nextWorkspace, previousWorkspace = null, actor = {}, role = null) {
  const data = nextWorkspace?.workspaceData || {}
  const previousData = previousWorkspace?.workspaceData || {}
  const agreements = Array.isArray(data.Agreements) ? data.Agreements : data.Agreements == null ? [] : null
  const clients = Array.isArray(nextWorkspace?.clients) ? nextWorkspace.clients : []
  if (!agreements) return 'Agreement records must be an array.'
  if (agreements.length > 10000) return 'The agreement register exceeds the 10,000-record limit.'
  if (clients.length > 10000) return 'The client register exceeds the 10,000-record limit.'

  const clientsById = new Map(clients.map((client) => [idOf(client?.id), client]))
  const previousAgreements = Array.isArray(previousData.Agreements) ? previousData.Agreements : []
  const previousById = new Map(previousAgreements.map((item) => [idOf(item?.id), item]))
  const ids = new Set()
  const codes = new Set()

  for (const agreement of agreements) {
    if (!isRecord(agreement)) return 'Each agreement must be an object.'
    const id = idOf(agreement.id)
    const previous = previousById.get(id) || null
    const recordChanged = !previous || businessRecordSnapshot(previous) !== businessRecordSnapshot(agreement)
    const name = text(agreement.agreement)
    const clientId = idOf(agreement.clientId)
    const client = clientsById.get(clientId)
    const status = text(agreement.status || 'Draft')
    const type = text(agreement.type)
    const feeModel = text(agreement.feeModel)
    const code = text(agreement.recordCode).toLowerCase()
    if (!id || id.length > 120 || ids.has(id)) return 'Agreement IDs must be present, valid and unique.'
    ids.add(id)
    if (!name || name.length > 200) return 'Agreement name is required and must not exceed 200 characters.'
    if (previous && !recordChanged) continue
    if (!clientId || !client) return 'Every changed agreement must reference an existing client by client ID.'
    if (!AGREEMENT_STATUSES.has(status)) return 'Agreement status is invalid.'
    if (!AGREEMENT_TYPES.has(type)) return 'Agreement type is invalid.'
    if (!FEE_MODELS.has(feeModel)) return 'Agreement fee model is invalid.'
    if (code) {
      if (code.length > 120 || codes.has(code)) return 'Agreement codes must be unique and must not exceed 120 characters.'
      codes.add(code)
    }
    const currency = text(agreement.currency || 'INR').toUpperCase()
    if (!/^[A-Z]{3}$/.test(currency)) return 'Agreement currency must be a three-letter ISO currency code.'
    if (text(agreement.client).length > 200 || text(agreement.clientAddress).length > 1000 || text(agreement.clientGstin).length > 32) return 'Agreement client snapshot fields exceed their supported length.'
    if (text(agreement.paymentTerms).length > 500 || text(agreement.noticePeriod).length > 120) return 'Agreement payment terms or notice period exceed their supported length.'
    if (!validMoney(agreement.fixedFee) || !validMoney(agreement.retainerAmount) || !validMoney(agreement.shortlistAmount)
        || !validMoney(agreement.completionAmount) || !validMoney(agreement.staffingRate) || !validMoney(agreement.value)) {
      return 'Agreement monetary terms must be non-negative and limited to two decimal places.'
    }
    if (!validRate(agreement.feeRate)) return 'Agreement fee rate must be between 0 and 100 percent with at most two decimal places.'
    if (!Number.isInteger(Number(agreement.replacementDays || 0)) || Number(agreement.replacementDays || 0) < 0 || Number(agreement.replacementDays || 0) > 3650) {
      return 'Agreement replacement guarantee must be a whole number of days between 0 and 3650.'
    }
    if (agreement.startDate && !validDateOnly(text(agreement.startDate))) return 'Agreement effective date must be a valid calendar date.'
    if (agreement.endDate && !validDateOnly(text(agreement.endDate))) return 'Agreement expiry date must be a valid calendar date.'
    if (agreement.startDate && agreement.endDate && agreement.endDate < agreement.startDate) return 'Agreement expiry date cannot be before its effective date.'
    if (feeModel === 'Contingency percentage' && !validRate(agreement.feeRate, { positive: true })) return 'Contingency agreements require a positive service fee percentage.'
    if (feeModel === 'Fixed fee per placement' && !validMoney(agreement.fixedFee, { positive: true })) return 'Fixed-fee agreements require a positive fee per placement.'
    if (feeModel === 'Retained search' && ![agreement.retainerAmount, agreement.shortlistAmount, agreement.completionAmount].some((value) => Number(value) > 0)) {
      return 'Retained-search agreements must define at least one positive milestone amount.'
    }
    if (feeModel === 'Contract staffing' && (!validMoney(agreement.staffingRate, { positive: true }) || !STAFFING_UNITS.has(text(agreement.staffingUnit)))) {
      return 'Contract-staffing agreements require a positive rate and a Days, Hours or Months billing unit.'
    }
    if (status === 'Active' && (!text(agreement.paymentTerms) || !text(agreement.startDate) || !text(agreement.endDate))) {
      return 'Active agreements require payment terms and effective/expiry dates.'
    }
    if ((agreement.approvalHistory !== undefined && (!Array.isArray(agreement.approvalHistory) || agreement.approvalHistory.length > 1000))
        || (agreement.versions !== undefined && (!Array.isArray(agreement.versions) || agreement.versions.length > 1000))) {
      return 'Agreement approval and version histories must be arrays of at most 1,000 entries.'
    }

    if (!previous && status !== 'Draft') return 'New agreements must start in Draft before approval.'
    if (previous) {
      if (idOf(previous.clientId) && idOf(previous.clientId) !== clientId) return 'An agreement cannot be reassigned to another client.'
      if (text(previous.recordCode) !== text(agreement.recordCode)) return 'An agreement code cannot be changed after creation.'
      const termsChanged = materialTerms(previous) !== materialTerms(agreement)
      if (previous.status === 'Active' && termsChanged && status === 'Active') {
        // The server audit layer will reopen the revised terms as Pending.
      } else if (previous.status !== status) {
        const allowed = previous.status === 'Draft' && status === 'Pending'
          || previous.status === 'Pending' && status === 'Active'
          || previous.status === 'Active' && status === 'Pending' && termsChanged
          || previous.status === 'Active' && status === 'Expired'
        if (!allowed) return 'Agreement status transition is not permitted.'
      }
      if (previous.status === 'Pending' && status === 'Active' && !userCanApproveAgreements(actor, role)) {
        return 'Your role cannot approve agreements. Ask the workspace owner to grant agreement approval permission.'
      }
      if (previous.status === 'Active' && termsChanged && !['Active', 'Pending'].includes(status)) {
        return 'Revised active agreement terms must return to Pending approval.'
      }
      if (previous.status === 'Expired' && termsChanged) return 'Expired agreement terms are immutable; create a new agreement for renewal.'
    }
  }

  for (const previous of previousAgreements) {
    if (!ids.has(idOf(previous?.id))) return 'Agreement records cannot be deleted; retain the signed history and mark the agreement Expired.'
  }

  for (const invoice of Array.isArray(data.Invoices) ? data.Invoices : []) {
    const agreementId = idOf(invoice?.agreementId)
    if (agreementId && !ids.has(agreementId)) return 'An invoice references an agreement that is not in the tenant agreement register.'
  }
  const agreementsById = new Map(agreements.map((item) => [idOf(item?.id), item]))
  const previousRequirements = Array.isArray(previousWorkspace?.requirements) ? previousWorkspace.requirements : []
  const previousRequirementsById = new Map(previousRequirements.map((item) => [idOf(item?.id), item]))
  for (const requirement of Array.isArray(nextWorkspace?.requirements) ? nextWorkspace.requirements : []) {
    const requirementId = idOf(requirement?.id)
    const previousRequirement = previousRequirementsById.get(requirementId) || null
    const agreementId = idOf(requirement?.agreementId)
    const previousAgreementId = idOf(previousRequirement?.agreementId)
    if (!agreementId) {
      if (previousAgreementId) return 'A requirement linked to an agreement cannot silently remove that agreement reference.'
      continue
    }
    const linkedAgreement = agreementsById.get(agreementId)
    if (!linkedAgreement) return 'A requirement references an agreement that is not in the tenant agreement register.'
    if (previousAgreementId && previousAgreementId !== agreementId) return 'A requirement agreement link is immutable after it is established; create a new requirement for a different contract.'
    if (previousRequirement && previousAgreementId === agreementId) {
      if (idOf(previousRequirement.clientId) && idOf(previousRequirement.clientId) !== idOf(requirement?.clientId)) {
        return 'A requirement linked to an agreement cannot be reassigned to another client.'
      }
      continue
    }
    if (!idOf(requirement?.clientId) || idOf(requirement.clientId) !== idOf(linkedAgreement.clientId)) {
      return 'A requirement and its agreement must reference the same tenant client ID.'
    }
    if (linkedAgreement.status !== 'Active') {
      return 'New requirements can only link to an Active, approved client agreement.'
    }
  }
  return ''
}

/** Stamp a versioned agreement snapshot on a newly linked requirement. */
export function applyRequirementAgreementSnapshots(nextWorkspace, previousWorkspace, actor, { at = new Date().toISOString() } = {}) {
  if (!isRecord(nextWorkspace) || !Array.isArray(nextWorkspace.requirements)) return nextWorkspace
  const agreementsById = new Map((Array.isArray(nextWorkspace.workspaceData?.Agreements) ? nextWorkspace.workspaceData.Agreements : []).map((item) => [idOf(item?.id), item]))
  const previousRows = Array.isArray(previousWorkspace?.requirements) ? previousWorkspace.requirements : []
  const previousById = new Map(previousRows.map((item) => [idOf(item?.id), item]))
  const actorId = text(actor?.id) || 'system'
  const actorName = text(actor?.name) || 'Workspace user'
  const requirements = nextWorkspace.requirements.map((input, index) => {
    if (!isRecord(input)) return input
    const agreementId = idOf(input.agreementId)
    if (!agreementId) return input
    const inputId = idOf(input.id)
    const previous = (inputId ? previousById.get(inputId) : previousRows[index]) || null
    if (previous && idOf(previous.agreementId) === agreementId) {
      const preserved = { ...input }
      for (const field of ['agreementName','agreementVersion','agreementSnapshot','agreementLinkedAt','agreementLinkedBy','agreementLinkedById']) {
        if (Object.prototype.hasOwnProperty.call(previous, field)) preserved[field] = previous[field]
        else delete preserved[field]
      }
      return preserved
    }
    const agreement = agreementsById.get(agreementId)
    if (!agreement || agreement.status !== 'Active') return input
    const history = versions(agreement)
    const latestEntry = history.reduce((selected, entry) =>
      !selected || (Number(entry?.version) || 0) > (Number(selected?.version) || 0) ? entry : selected, null)
    const latest = Number(latestEntry?.version) || 1
    // Approval/status can change without a commercial version. Capture the exact
    // immutable terms stored for the selected version, not the mutable current row.
    const snapshot = isRecord(latestEntry?.terms) ? latestEntry.terms : terms(agreement)
    return {
      ...input,
      agreementName: text(agreement.agreement),
      agreementVersion: latest,
      agreementSnapshot: snapshot,
      agreementLinkedAt: at,
      agreementLinkedBy: actorName,
      agreementLinkedById: actorId,
    }
  })
  return { ...nextWorkspace, requirements }
}

/** Ignore browser-supplied history metadata and stamp agreement changes on the server. */
export function applyAgreementAudit(nextWorkspace, previousWorkspace, actor, {
  at = new Date().toISOString(),
  createId = () => '',
} = {}) {
  if (!isRecord(nextWorkspace) || !isRecord(nextWorkspace.workspaceData) || !Array.isArray(nextWorkspace.workspaceData.Agreements)) return nextWorkspace
  const actorId = text(actor?.id) || 'system'
  const actorName = text(actor?.name) || 'Workspace user'
  const clientsById = new Map((Array.isArray(nextWorkspace.clients) ? nextWorkspace.clients : []).map((client) => [idOf(client?.id), client]))
  const previousRows = Array.isArray(previousWorkspace?.workspaceData?.Agreements) ? previousWorkspace.workspaceData.Agreements : []
  const previousById = new Map(previousRows.map((item) => [idOf(item?.id), item]))
  const Agreements = nextWorkspace.workspaceData.Agreements.map((input) => {
    if (!isRecord(input)) return input
    const previous = previousById.get(idOf(input.id)) || null
    if (previous && businessRecordSnapshot(previous) === businessRecordSnapshot(input)) return previous
    const client = clientsById.get(idOf(input.clientId))
    let record = { ...input }
    if (!previous || (!idOf(previous.clientId) && idOf(record.clientId))) {
      record.client = text(record.client) || text(client?.company)
      record.clientAddress = text(record.clientAddress) || text(client?.billingAddress)
      record.clientGstin = text(record.clientGstin) || text(client?.gstin)
      record.currency = text(record.currency || 'INR').toUpperCase()
      record.status = 'Draft'
    } else {
      record.client = text(previous.client) || text(record.client) || text(client?.company)
      record.clientAddress = text(previous.clientAddress) || text(record.clientAddress) || text(client?.billingAddress)
      record.clientGstin = text(previous.clientGstin) || text(record.clientGstin) || text(client?.gstin)
      record.currency = text(record.currency || previous.currency || 'INR').toUpperCase()
      if (previous.status === 'Active' && materialTerms(previous) !== materialTerms(record)) {
        record.status = 'Pending'
        record.approvedAt = ''
        record.approvedBy = ''
        record.approvedById = ''
      }
    }

    const previousHistory = approvalHistory(previous)
    const history = previousHistory.map((entry, index) => isRecord(entry)
      ? { ...entry, id: text(entry.id) || createId(), actorId: text(entry.actorId) || 'legacy-import', by: text(entry.by) || 'legacy-import' }
      : { id: createId(), status: 'Legacy history', at, by: 'legacy-import', actorId: 'legacy-import' })
    const previousVersions = versions(previous)
    const versionHistory = previousVersions.map((entry, index) => isRecord(entry)
      ? { ...entry, savedById: text(entry.savedById) || 'legacy-import', savedBy: text(entry.savedBy) || 'legacy-import' }
      : entry)
    const priorTerms = previous ? terms(previous) : null
    const nextTerms = terms(record)
    const businessChanged = !previous || JSON.stringify(priorTerms) !== JSON.stringify(nextTerms)
    const statusChanged = Boolean(previous && previous.status !== record.status)
    const nextHistory = history
    if (statusChanged) {
      const action = record.status === 'Pending' ? (previous.status === 'Active' ? 'Revision submitted' : 'Submitted') : record.status === 'Active' ? 'Approved' : 'Expired'
      nextHistory.push({ id: createId(), status: action, at, by: actorName, actorId })
    }
    let nextVersions = versionHistory
    if (!nextVersions.length && previous) {
      nextVersions = [{ version: 1, savedAt: previous.updatedAt || previous.createdAt || at, savedBy: 'legacy-import', savedById: 'legacy-import', terms: terms(previous) }]
    }
    if (businessChanged) {
      const last = nextVersions[nextVersions.length - 1]
      const version = Number(last?.version) + 1 || 1
      nextVersions = [...nextVersions, { version, savedAt: at, savedBy: actorName, savedById: actorId, terms: nextTerms }]
    }
    const createdAt = previous?.createdAt || at
    const createdBy = previous ? (previous.createdBy || 'legacy-import') : actorId
    const updatedAt = businessChanged || statusChanged ? at : (previous?.updatedAt || at)
    const updatedBy = businessChanged || statusChanged ? actorId : (previous ? (previous.updatedBy || 'legacy-import') : actorId)
    const approvedAt = record.status === 'Active'
      ? (statusChanged && previous?.status === 'Pending' ? at : previous?.approvedAt || record.approvedAt || '')
      : ''
    const approvedBy = record.status === 'Active'
      ? (statusChanged && previous?.status === 'Pending' ? actorName : previous?.approvedBy || record.approvedBy || '')
      : ''
    const approvedById = record.status === 'Active'
      ? (statusChanged && previous?.status === 'Pending' ? actorId : previous?.approvedById || record.approvedById || '')
      : ''
    return {
      ...record,
      approvalHistory: nextHistory,
      versions: nextVersions,
      createdAt,
      createdBy,
      updatedAt,
      updatedBy,
      approvedAt,
      approvedBy,
      approvedById,
    }
  })
  return { ...nextWorkspace, workspaceData: { ...nextWorkspace.workspaceData, Agreements } }
}
