const BILLING_MODELS = new Set(['Placement Fee', 'Retained Search', 'Contract Staffing'])
const STAFFING_UNITS = new Set(['Days', 'Hours', 'Months'])
const rounded = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100
const near = (actual, expected) => Math.abs(Number(actual) - Number(expected)) <= 0.01
const idOf = (value) => value == null ? '' : String(value)
const positive = (value) => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value)) && Number(value) > 0

function validDateOnly(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

function modelForAgreement(feeModel) {
  const model = String(feeModel || '').trim().toLowerCase()
  if (model === 'contingency percentage' || model === 'fixed fee per placement') return 'Placement Fee'
  if (model === 'retained search') return 'Retained Search'
  if (model === 'contract staffing') return 'Contract Staffing'
  return 'Custom'
}

function clientMatches(invoice, agreement, previousInvoice = null, sameAgreement = false) {
  if (invoice.clientId && agreement.clientId) return idOf(invoice.clientId) === idOf(agreement.clientId)
  // Preserve a legacy invoice's captured client name only when it already
  // references the same agreement. New links always require stable client IDs.
  return Boolean(sameAgreement && previousInvoice
    && String(previousInvoice.client || '').trim().toLowerCase() === String(agreement.client || '').trim().toLowerCase())
}

function adjustmentReason(invoice) {
  const reason = String(invoice.manualAdjustmentReason || '').trim()
  return reason.length >= 8 && reason.length <= 500
}

function validateModelFields(invoice, model) {
  const lines = Array.isArray(invoice.lineItems) ? invoice.lineItems : []
  if (model === 'Retained Search') {
    if (!String(invoice.milestone || '').trim()) return 'Retained-search invoices need a named milestone.'
    if (!validDateOnly(invoice.milestoneDate)) return 'Retained-search invoices need a valid milestone completion date.'
    if (!positive(invoice.milestoneAmount)) return 'Retained-search milestone amount must be positive.'
    if (lines.length !== 1 || !String(lines[0]?.description || '').trim() || !near(lines[0]?.amount, invoice.milestoneAmount)) {
      return 'Retained-search invoice line must match its milestone description and amount.'
    }
  }
  if (model === 'Contract Staffing') {
    if (!validDateOnly(invoice.billingPeriodStart) || !validDateOnly(invoice.billingPeriodEnd)) return 'Contract-staffing invoices need valid billing-period dates.'
    if (invoice.billingPeriodEnd < invoice.billingPeriodStart) return 'Contract-staffing billing period end cannot be before its start.'
    if (!positive(invoice.staffingQuantity) || !positive(invoice.staffingRate)) return 'Contract-staffing quantity and rate must be positive.'
    if (!STAFFING_UNITS.has(invoice.staffingUnit)) return 'Contract-staffing unit must be Days, Hours or Months.'
    if (lines.length !== 1 || !String(lines[0]?.description || '').trim() || !near(lines[0]?.amount, rounded(Number(invoice.staffingQuantity) * Number(invoice.staffingRate)))) {
      return 'Contract-staffing invoice line must match the entered quantity multiplied by the agreed rate.'
    }
  }
  return ''
}

export function validateAgreementInvoice(invoice, workspace, previousInvoice = null) {
  const data = workspace?.workspaceData || {}
  const agreements = Array.isArray(data.Agreements) ? data.Agreements : []
  const agreement = invoice.agreementId ? agreements.find((item) => idOf(item.id) === idOf(invoice.agreementId)) : null
  if (invoice.agreementId && !agreement) return 'Invoice must reference an existing agreement in this workspace.'

  const sameAgreement = Boolean(previousInvoice && idOf(previousInvoice.agreementId) && idOf(previousInvoice.agreementId) === idOf(invoice.agreementId))
  const previousSnapshot = sameAgreement ? previousInvoice.agreementTermsSnapshot : null
  const versionHistory = Array.isArray(agreement?.versions) ? agreement.versions : []
  const currentAgreementVersion = versionHistory.reduce((max, item) => Math.max(max, Number(item?.version) || 0), 0) || 1
  if (sameAgreement && (invoice.agreementVersion ?? null) !== (previousInvoice.agreementVersion ?? null)) {
    return 'Invoice agreement version cannot be changed after the invoice is linked to an agreement.'
  }
  if (!sameAgreement && invoice.agreementVersion != null && Number(invoice.agreementVersion) !== currentAgreementVersion) {
    return 'New invoice agreement version does not match the current approved agreement version.'
  }
  const snapshot = previousSnapshot || invoice.agreementTermsSnapshot
  const terms = snapshot || agreement || {}
  const derivedModel = modelForAgreement(terms.feeModel || agreement?.feeModel)
  const model = invoice.billingModel || (derivedModel === 'Custom' ? 'Placement Fee' : derivedModel)
  if (!BILLING_MODELS.has(model)) return 'Invoice has an unsupported billing model.'

  const modelError = validateModelFields(invoice, model)
  if (modelError) return modelError

  const reason = adjustmentReason(invoice)
  if (invoice.manualAdjustmentReason && !reason) return 'Manual billing adjustment reason must contain 8–500 characters.'

  if (agreement) {
    if (agreement.status !== 'Active' && !sameAgreement) return 'New invoices can only use an active client agreement.'
    if (!clientMatches(invoice, agreement, previousInvoice, sameAgreement)) return 'Invoice must reference the same tenant client ID as the selected agreement.'
    if (derivedModel !== 'Custom' && model !== derivedModel) return 'Invoice billing model does not match the selected agreement.'
    if (derivedModel === 'Custom' && !reason) return 'Custom agreements require a documented manual billing adjustment reason.'

    if (sameAgreement && previousSnapshot && JSON.stringify(invoice.agreementTermsSnapshot || null) !== JSON.stringify(previousSnapshot)) {
      return 'Invoice agreement terms snapshot cannot be changed after creation.'
    }
    if (!sameAgreement && !snapshot) return 'New agreement-linked invoices must store a terms snapshot.'

    if (invoice.issued) {
      if (!validDateOnly(invoice.issued)) return 'Invoice issue date must be a valid calendar date.'
      if (terms.startDate && invoice.issued < terms.startDate) return 'Invoice issue date is before the agreement effective date.'
      if (terms.endDate && invoice.issued > terms.endDate) return 'Invoice issue date is after the agreement expiry date.'
    }

    if (!sameAgreement && snapshot) {
      if (snapshot.feeModel && snapshot.feeModel !== agreement.feeModel) return 'Invoice agreement snapshot does not match the selected agreement fee model.'
      if (snapshot.clientId && agreement.clientId && idOf(snapshot.clientId) !== idOf(agreement.clientId)) return 'Invoice agreement snapshot does not match the selected client.'
      for (const field of ['feeRate', 'fixedFee', 'retainerAmount', 'shortlistAmount', 'completionAmount', 'staffingRate', 'value']) {
        if (snapshot[field] !== undefined && !near(snapshot[field] || 0, agreement[field] || 0)) return 'Invoice agreement snapshot no longer matches the selected agreement terms.'
      }
      for (const field of ['startDate', 'endDate']) {
        if (snapshot[field] !== undefined && (snapshot[field] || '') !== (agreement[field] || '')) return 'Invoice agreement snapshot no longer matches the agreement dates.'
      }
      if (snapshot.staffingUnit && snapshot.staffingUnit !== agreement.staffingUnit) return 'Invoice agreement snapshot does not match the staffing unit.'
    }
  }

  if (model === 'Placement Fee') {
    const candidates = Array.isArray(workspace?.candidates) ? workspace.candidates : []
    const placements = Array.isArray(data.Placements) ? data.Placements : []
    const lines = Array.isArray(invoice.lineItems) ? invoice.lineItems : []
    if (!lines.length && (agreement || invoice.lineItems !== undefined)) return 'Placement invoices need candidate fee lines.'
    for (const line of lines) {
      const candidate = candidates.find((item) => idOf(item.id) === idOf(line.candidateId))
      if (!candidate) return 'Placement invoice line must reference an existing candidate record.'
      const placement = placements.find((item) => {
        const linked = item.candidateId ? idOf(item.candidateId) === idOf(candidate.id) : String(item.candidate || '').trim().toLowerCase() === String(candidate.name || '').trim().toLowerCase()
        return linked && item.status === 'Joined' && String(item.client || '').trim().toLowerCase() === String(invoice.client || '').trim().toLowerCase()
      })
      if (!placement) return 'Placement invoice candidates must have a Joined placement for the selected client.'
      if (!agreement || derivedModel === 'Custom') continue
      let expected = 0
      if (terms.feeModel === 'Fixed fee per placement') expected = Number(terms.fixedFee) || 0
      else if (terms.feeModel === 'Contingency percentage') expected = Number(placement.offerAmount) * Number(terms.feeRate) / 100
      if (!positive(expected)) return 'Selected agreement needs a positive fixed fee or percentage rate and offered salary.'
      if (!near(line.amount, expected) && !reason) return 'Placement fee differs from the agreement rate; add a manual adjustment reason to continue.'
    }
  }

  if (!agreement) return ''

  if (model === 'Retained Search') {
    const milestone = String(invoice.milestone || '').trim().toLowerCase()
    const schedule = {
      'initial retainer': Number(terms.retainerAmount) || 0,
      'retainer': Number(terms.retainerAmount) || 0,
      'shortlist': Number(terms.shortlistAmount) || 0,
      'completion': Number(terms.completionAmount) || 0,
    }
    const agreedAmount = schedule[milestone]
    if (agreedAmount > 0 && !near(invoice.milestoneAmount, agreedAmount) && !reason) return 'Retained-search milestone amount differs from the agreement schedule; document the adjustment reason.'
    if (!(agreedAmount > 0) && !reason) return 'The selected retained-search milestone is not priced in the agreement; document the manual billing reason.'
    if (Number(terms.value) > 0) {
      const prior = (Array.isArray(data.Invoices) ? data.Invoices : []).filter((item) => idOf(item.id) !== idOf(invoice.id)
        && idOf(item.agreementId) === idOf(agreement.id) && item.billingModel === 'Retained Search' && item.status !== 'Credited')
        .reduce((sum, item) => sum + (Number(item.subtotal) || Number(item.milestoneAmount) || 0), 0)
      if (prior + Number(invoice.milestoneAmount) > Number(terms.value) + 0.01 && !reason) return 'Retained-search invoices exceed the agreement value; document the approved exception.'
    }
  }

  if (model === 'Contract Staffing') {
    if (!positive(terms.staffingRate) || !STAFFING_UNITS.has(terms.staffingUnit)) return 'Contract-staffing agreement must define its agreed rate and billing unit.'
    const rateMatches = near(invoice.staffingRate, terms.staffingRate)
    const unitMatches = invoice.staffingUnit === terms.staffingUnit
    if ((!rateMatches || !unitMatches) && !reason) return 'Contract-staffing rate or unit differs from the agreement; document the approved adjustment.'
  }

  return ''
}
