import { validateAgreementInvoice } from './agreementInvoiceValidation.js'
import { agreementTermsSnapshot } from './agreementRegistryValidation.js'
import { validateCollectionReceipts } from './collectionReceiptLifecycle.js'
import { buildInvoiceAdjustmentTaxSnapshot, invoiceAdjustmentNetAmount, invoiceGrossAmount, INVOICE_ADJUSTMENT_TAX_BASIS, roundMoney } from '../shared/invoiceAdjustmentTax.js'

const invoiceStatuses = new Set(['Draft', 'Pending Approval', 'Approved', 'Sent', 'Partially Paid', 'Overdue', 'Paid', 'Credited'])
const adjustmentStatuses = new Set(['Draft', 'Pending Approval', 'Approved', 'Issued'])

const finiteAmount = (value) => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value))
const rounded = (value) => Math.round((value + Number.EPSILON) * 100) / 100
const near = (actual, expected) => Math.abs(Number(actual) - expected) <= 0.01
const idOf = (record) => record?.id == null ? '' : String(record.id)
const changed = (before, after) => JSON.stringify(before ?? null) !== JSON.stringify(after ?? null)

const issuedInvoiceStatuses = new Set(['Sent', 'Partially Paid', 'Overdue', 'Paid', 'Credited'])
const invoiceImmutableFields = [
  'id', 'invoice', 'clientId', 'client', 'clientAddress', 'clientGstin',
  'agreementId', 'agreement', 'agreementTermsSnapshot', 'agreementVersion', 'billingModel',
  'candidateIds', 'candidateNames', 'candidate', 'candidateId', 'candidateLabel',
  'lineItems', 'subtotal', 'taxRate', 'gstAmount', 'tdsRate', 'tdsAmount', 'amount',
  'currency', 'issued', 'dueDate', 'paymentTerms', 'milestone', 'milestoneDate',
  'milestoneAmount', 'billingPeriodStart', 'billingPeriodEnd', 'staffingQuantity',
  'staffingUnit', 'staffingRate', 'manualAdjustmentReason',
]
const adjustmentImmutableFields = [
  'id', 'number', 'kind', 'amount', 'date', 'reason', 'invoiceId',
  'originalInvoiceAmount', 'adjustedBalance', 'taxableAmount', 'gstAmount', 'tdsAmount',
  'netAmount', 'taxRate', 'tdsRate', 'taxBasis',
]
const adjustmentTransitions = {
  Draft: new Set(['Pending Approval']),
  'Pending Approval': new Set(['Approved']),
  Approved: new Set(['Issued']),
  Issued: new Set(),
}

function isIssuedInvoice(invoice) {
  return Boolean(String(invoice?.issued || '').trim()) || issuedInvoiceStatuses.has(invoice?.status)
}

function adjustmentIdentity(note, index) {
  return String(note?.id || note?.number || `legacy-adjustment-${index}`)
}

function validateInvoiceMutation(invoice, previousInvoice) {
  const label = invoice.invoice || idOf(invoice) || 'Invoice'
  const wasIssued = Boolean(previousInvoice && isIssuedInvoice(previousInvoice))
  if (wasIssued && (!isIssuedInvoice(invoice) || !issuedInvoiceStatuses.has(invoice.status))) {
    return `Issued invoice ${label} cannot return to a draft or approval state.`
  }

  if (wasIssued) {
    for (const field of invoiceImmutableFields) {
      if (changed(previousInvoice[field], invoice[field])) {
        return `Issued invoice ${label} has immutable ${field} details; use an approved credit or debit note instead.`
      }
    }
  }

  const previousAdjustments = Array.isArray(previousInvoice?.adjustments) ? previousInvoice.adjustments : []
  const nextAdjustments = Array.isArray(invoice.adjustments) ? invoice.adjustments : []
  if (nextAdjustments.length < previousAdjustments.length) {
    return `Invoice ${label} credit/debit note history cannot be removed.`
  }

  for (let index = 0; index < previousAdjustments.length; index += 1) {
    const before = previousAdjustments[index]
    const after = nextAdjustments[index]
    if (!after || adjustmentIdentity(before, index) !== adjustmentIdentity(after, index)) {
      return `Invoice ${label} credit/debit note history cannot be removed or reordered.`
    }
    for (const field of adjustmentImmutableFields) {
      if (changed(before[field], after[field])) {
        return `Invoice ${label} adjustment ${field} is immutable; create a separate correcting note.`
      }
    }
    if (before.status !== after.status && !adjustmentTransitions[before.status]?.has(after.status)) {
      return `Invoice ${label} adjustment status must advance through Draft, Pending Approval, Approved and Issued.`
    }
  }

  for (let index = previousAdjustments.length; index < nextAdjustments.length; index += 1) {
    const note = nextAdjustments[index]
    if (!note || note.status !== 'Draft') {
      return `New adjustments on invoice ${label} must start in Draft.`
    }
  }

  return ''
}

function collectionReferencesInvoice(collection, invoice) {
  const invoiceId = idOf(invoice)
  const invoiceNumber = String(invoice?.invoice || '').trim().toLowerCase()
  if (String(collection?.invoiceId || '') === invoiceId) return true
  if (invoiceNumber && String(collection?.invoice || '').trim().toLowerCase() === invoiceNumber) return true
  return Array.isArray(collection?.allocations) && collection.allocations.some((allocation) => (
    String(allocation?.invoiceId || '') === invoiceId
    || (invoiceNumber && String(allocation?.invoice || '').trim().toLowerCase() === invoiceNumber)
  ))
}

function invoiceHasReferences(invoice, workspaceData) {
  const collections = Array.isArray(workspaceData?.Collections) ? workspaceData.Collections : []
  if (collections.some((collection) => collectionReferencesInvoice(collection, invoice))) return true
  return (Array.isArray(workspaceData?.CollectionFollowUps) ? workspaceData.CollectionFollowUps : [])
    .some((followUp) => String(followUp?.invoiceId || '') === idOf(invoice))
}

function validateInvoice(invoice, allInvoices, workspace, previousInvoice = null) {
  const label = invoice.invoice || idOf(invoice) || 'New invoice'
  if (typeof invoice.invoice !== 'string' || !invoice.invoice.trim()) return `Invoice number is required for ${label}.`
  const duplicates = allInvoices.filter((item) => item !== invoice && String(item.invoice || '').trim().toLowerCase() === invoice.invoice.trim().toLowerCase())
  if (duplicates.length) return `Invoice number “${invoice.invoice}” is already in use.`
  if (!finiteAmount(invoice.amount) || Number(invoice.amount) <= 0) return `Invoice ${label} must have a positive, valid total.`
  if (invoice.status && !invoiceStatuses.has(invoice.status)) return `Invoice ${label} has an unsupported status.`

  for (const field of ['taxRate', 'tdsRate']) {
    if (invoice[field] !== undefined && (!finiteAmount(invoice[field]) || Number(invoice[field]) < 0 || Number(invoice[field]) > 100)) return `Invoice ${label} has an invalid ${field === 'taxRate' ? 'GST' : 'TDS'} percentage.`
  }

  if (invoice.lineItems !== undefined) {
    if (!Array.isArray(invoice.lineItems) || !invoice.lineItems.length) return `Invoice ${label} needs at least one billing line.`
    const billingModel = invoice.billingModel || 'Placement Fee'
    const seen = new Set()
    for (const line of invoice.lineItems) {
      if (!line || !finiteAmount(line.amount) || Number(line.amount) < 0) return `Invoice ${label} has an invalid billing line.`
      if (billingModel === 'Placement Fee') {
        if (line.candidateId == null) return `Invoice ${label} has a placement fee line without a candidate record ID.`
        const candidateId = String(line.candidateId)
        if (seen.has(candidateId)) return `Invoice ${label} has a duplicate candidate fee line.`
        seen.add(candidateId)
      } else if (!String(line.description || '').trim() || line.candidateId != null) {
        return `Invoice ${label} has an invalid non-placement billing line.`
      }
    }
  }

  const hasNonZeroTaxRate = ['taxRate', 'tdsRate'].some((field) => invoice[field] !== undefined && Number(invoice[field]) !== 0)
  if (hasNonZeroTaxRate || ['subtotal', 'gstAmount', 'tdsAmount'].some((field) => invoice[field] !== undefined)) {
    if (!['subtotal', 'gstAmount', 'tdsAmount'].every((field) => finiteAmount(invoice[field]))) return `Invoice ${label} has incomplete tax totals.`
    if (Number(invoice.subtotal) <= 0) return `Invoice ${label} needs a positive subtotal.`
    if (invoice.lineItems && !near(invoice.lineItems.reduce((sum, line) => sum + Number(line.amount), 0), Number(invoice.subtotal))) return `Invoice ${label} subtotal does not match its fee lines.`
    const expectedGst = rounded(Number(invoice.subtotal) * (Number(invoice.taxRate) || 0) / 100)
    const expectedTds = rounded(Number(invoice.subtotal) * (Number(invoice.tdsRate) || 0) / 100)
    const expectedTotal = rounded(Number(invoice.subtotal) + expectedGst - expectedTds)
    if (!near(invoice.gstAmount, expectedGst) || !near(invoice.tdsAmount, expectedTds) || !near(invoice.amount, expectedTotal)) return `Invoice ${label} totals do not reconcile with the entered rates.`
  }

  if (invoice.adjustments !== undefined) {
    if (!Array.isArray(invoice.adjustments)) return `Invoice ${label} adjustments are invalid.`
    const numbers = new Set()
    const ids = new Set()
    let issuedCreditNet = 0
    let issuedDebitNet = 0
    let issuedCreditGross = 0
    let issuedDebitGross = 0
    for (const note of invoice.adjustments) {
      if (!note || !['Credit', 'Debit'].includes(note.kind) || !adjustmentStatuses.has(note.status) || !finiteAmount(note.amount) || Number(note.amount) <= 0 || String(note.reason || '').trim().length < 8 || String(note.reason || '').trim().length > 500) return `Invoice ${label} has an invalid credit or debit note; its reason must contain 8–500 characters.`
      if (note.number) {
        const number = String(note.number).trim().toLowerCase()
        if (numbers.has(number)) return `Invoice ${label} has duplicate adjustment numbers.`
        numbers.add(number)
      }
      if (note.id) {
        const id = String(note.id)
        if (ids.has(id)) return `Invoice ${label} has duplicate adjustment records.`
        ids.add(id)
      }
      const taxSnapshotFields = ['taxableAmount', 'gstAmount', 'tdsAmount', 'netAmount', 'taxRate', 'tdsRate', 'taxBasis']
      const hasTaxSnapshot = taxSnapshotFields.some((field) => note[field] !== undefined)
      if (hasTaxSnapshot) {
        const expected = buildInvoiceAdjustmentTaxSnapshot(note.amount, invoice)
        const expectedTaxRate = invoice.taxRate == null || invoice.taxRate === '' ? 0 : Number(invoice.taxRate)
        const expectedTdsRate = invoice.tdsRate == null || invoice.tdsRate === '' ? 0 : Number(invoice.tdsRate)
        const snapshotValid = expected
          && note.taxBasis === INVOICE_ADJUSTMENT_TAX_BASIS
          && roundMoney(note.amount) === Number(note.amount)
          && ['taxableAmount', 'gstAmount', 'tdsAmount', 'netAmount', 'taxRate', 'tdsRate'].every((field) => finiteAmount(note[field]))
          && near(note.taxableAmount, expected.taxableAmount)
          && near(note.gstAmount, expected.gstAmount)
          && near(note.tdsAmount, expected.tdsAmount)
          && near(note.netAmount, expected.netAmount)
          && near(note.taxRate, expectedTaxRate)
          && near(note.tdsRate, expectedTdsRate)
        if (!snapshotValid) return `Invoice ${label} has an inconsistent credit/debit note tax snapshot.`
      }
      if (note.status === 'Issued') {
        const netImpact = invoiceAdjustmentNetAmount(note)
        const grossImpact = Number(note.amount)
        if (note.kind === 'Credit') {
          issuedCreditNet += netImpact
          issuedCreditGross += grossImpact
        } else {
          issuedDebitNet += netImpact
          issuedDebitGross += grossImpact
        }
      }
    }
    if (issuedCreditNet > Number(invoice.amount) + issuedDebitNet + 0.01) return `Issued credit notes exceed the available value on invoice ${label} after TDS reconciliation.`
    if (issuedCreditGross > invoiceGrossAmount(invoice) + issuedDebitGross + 0.01) return `Issued credit notes exceed the original gross invoice value on invoice ${label}.`
  }
  const lifecycleError = validateInvoiceMutation(invoice, previousInvoice)
  if (lifecycleError) return lifecycleError
  const agreementError = validateAgreementInvoice(invoice, workspace, previousInvoice)
  if (agreementError) return agreementError
  return ''
}

export function validateFinanceWorkspace(nextWorkspace, previousWorkspace = null) {
  const nextData = nextWorkspace?.workspaceData || {}
  const previousData = previousWorkspace?.workspaceData || {}
  const invoices = Array.isArray(nextData.Invoices) ? nextData.Invoices : []
  const previousInvoices = Array.isArray(previousData.Invoices) ? previousData.Invoices : []
  const previousInvoiceById = new Map(previousInvoices.map((invoice) => [idOf(invoice), invoice]))
  const nextInvoiceIds = new Set(invoices.map((invoice) => idOf(invoice)).filter(Boolean))

  for (const previousInvoice of previousInvoices) {
    const previousId = idOf(previousInvoice)
    if (!previousId || nextInvoiceIds.has(previousId)) continue
    const referenced = invoiceHasReferences(previousInvoice, previousData) || invoiceHasReferences(previousInvoice, nextData)
    if (isIssuedInvoice(previousInvoice) || referenced) {
      return `Invoice ${previousInvoice.invoice || previousId} cannot be deleted after issue or financial reference; preserve its history and use a credit/debit note.`
    }
  }

  for (const invoice of invoices) {
    const previous = previousInvoiceById.get(idOf(invoice))
    if (!previous || changed(previous, invoice)) {
      const error = validateInvoice(invoice, invoices, nextWorkspace, previous)
      if (error) return error
    }
  }

  return validateCollectionReceipts({
    collections: Array.isArray(nextData.Collections) ? nextData.Collections : [],
    previousCollections: Array.isArray(previousData.Collections) ? previousData.Collections : [],
    invoices,
    previousInvoices,
  })
}


/**
 * Replaces browser-supplied invoice audit metadata with server-owned actor/time
 * history. Financial facts are validated separately before this projection.
 */
export function applyInvoiceAgreementSnapshots(nextWorkspace, previousWorkspace, { at = new Date().toISOString() } = {}) {
  if (!nextWorkspace?.workspaceData || !Array.isArray(nextWorkspace.workspaceData.Invoices)) return nextWorkspace
  const agreements = Array.isArray(nextWorkspace.workspaceData.Agreements) ? nextWorkspace.workspaceData.Agreements : []
  const agreementsById = new Map(agreements.map((agreement) => [String(agreement?.id ?? ''), agreement]))
  const previousInvoices = Array.isArray(previousWorkspace?.workspaceData?.Invoices) ? previousWorkspace.workspaceData.Invoices : []
  const previousById = new Map(previousInvoices.map((invoice) => [String(invoice?.id ?? ''), invoice]))
  const invoices = nextWorkspace.workspaceData.Invoices.map((invoice) => {
    if (!invoice || typeof invoice !== 'object' || Array.isArray(invoice)) return invoice
    const agreementId = String(invoice.agreementId ?? '').trim()
    if (!agreementId) return { ...invoice, agreementVersion: null, agreementTermsSnapshot: null, agreementName: '' }
    const previous = previousById.get(String(invoice.id ?? '')) || null
    const sameAgreement = Boolean(previous && String(previous.agreementId ?? '').trim() === agreementId)
    if (sameAgreement) {
      return {
        ...invoice,
        agreementName: previous.agreementName || invoice.agreementName || '',
        agreementVersion: previous.agreementVersion ?? null,
        agreementTermsSnapshot: previous.agreementTermsSnapshot ?? null,
      }
    }
    const agreement = agreementsById.get(agreementId)
    if (!agreement) return invoice
    const versions = Array.isArray(agreement.versions) ? agreement.versions : []
    const agreementVersion = versions.reduce((max, item) => Math.max(max, Number(item?.version) || 0), 0) || 1
    return {
      ...invoice,
      agreementName: agreement.agreement || '',
      agreementVersion,
      agreementTermsSnapshot: { ...agreementTermsSnapshot(agreement), capturedAt: at },
    }
  })
  return { ...nextWorkspace, workspaceData: { ...nextWorkspace.workspaceData, Invoices: invoices } }
}

export function applyInvoiceAudit(nextWorkspace, previousWorkspace, actor, { at = new Date().toISOString(), createId = () => '' } = {}) {
  const nextData = nextWorkspace?.workspaceData || {}
  const previousData = previousWorkspace?.workspaceData || {}
  const previousInvoices = Array.isArray(previousData.Invoices) ? previousData.Invoices : []
  const previousById = new Map(previousInvoices.map((invoice) => [idOf(invoice), invoice]))
  const actorId = String(actor?.id || '')
  const approvalStatuses = new Set(['Draft', 'Pending Approval', 'Approved', 'Sent'])

  const invoices = (Array.isArray(nextData.Invoices) ? nextData.Invoices : []).map((invoice) => {
    const previous = previousById.get(idOf(invoice)) || null
    const previousHistory = Array.isArray(previous?.approvalHistory) ? previous.approvalHistory : []
    let approvalHistory = previous ? previousHistory : []
    if (!previous) {
      approvalHistory = [{ status: invoice.status || 'Draft', action: 'created', at, by: actorId }]
    } else if (previous.status !== invoice.status && approvalStatuses.has(invoice.status)) {
      approvalHistory = [...previousHistory, { status: invoice.status, at, by: actorId }]
    }

    const previousAdjustments = Array.isArray(previous?.adjustments) ? previous.adjustments : []
    const previousAdjustmentsByIdentity = new Map(previousAdjustments.map((note, index) => [adjustmentIdentity(note, index), note]))
    const adjustments = (Array.isArray(invoice.adjustments) ? invoice.adjustments : []).map((note, index) => {
      const identity = adjustmentIdentity(note, index)
      const before = previousAdjustmentsByIdentity.get(identity)
      if (!before) {
        const generatedId = note.id ? '' : (typeof createId === 'function' ? createId() : '')
        const id = note.id || (generatedId ? `ADJ-${generatedId}` : `ADJ-${at.replace(/[^0-9]/g, '').slice(0, 14)}-${index}`)
        return {
          ...note,
          id,
          status: 'Draft',
          createdAt: at,
          createdBy: actorId,
          issuedAt: '',
          issuedBy: '',
          history: [{ status: 'Draft', at, by: actorId }],
        }
      }
      const beforeHistory = Array.isArray(before.history) ? before.history : []
      const statusChanged = before.status !== note.status
      const history = statusChanged
        ? [...beforeHistory, { status: note.status, at, by: actorId }]
        : beforeHistory
      return {
        ...note,
        id: before.id || note.id,
        createdAt: before.createdAt || at,
        createdBy: before.createdBy || actorId,
        issuedAt: statusChanged && note.status === 'Issued' ? at : before.issuedAt || '',
        issuedBy: statusChanged && note.status === 'Issued' ? actorId : before.issuedBy || '',
        history,
      }
    })

    const sameAgreement = Boolean(previous && idOf(previous.agreementId) && idOf(previous.agreementId) === idOf(invoice.agreementId))
    const linkedAgreement = invoice.agreementId
      ? (Array.isArray(nextData.Agreements) ? nextData.Agreements.find((item) => idOf(item.id) === idOf(invoice.agreementId)) : null)
      : null
    const agreementVersionHistory = Array.isArray(linkedAgreement?.versions) ? linkedAgreement.versions : []
    const currentAgreementVersion = agreementVersionHistory.reduce((max, item) => Math.max(max, Number(item?.version) || 0), 0) || 1
    const agreementVersion = !invoice.agreementId
      ? null
      : sameAgreement
        ? previous.agreementVersion ?? null
        : currentAgreementVersion
    const serverAgreementSnapshot = !invoice.agreementId
      ? null
      : sameAgreement
        ? previous.agreementTermsSnapshot ?? null
        : linkedAgreement
          ? { ...agreementTermsSnapshot(linkedAgreement), capturedAt: at }
          : invoice.agreementTermsSnapshot ?? null
    const businessChanged = !previous || Object.keys(invoice).some((key) => (
      !['createdAt', 'createdBy', 'updatedAt', 'updatedBy', 'approvalHistory', 'adjustments'].includes(key)
      && changed(previous[key], invoice[key])
    )) || changed(previous?.adjustments || [], invoice.adjustments || [])
      || changed(previous?.approvalHistory || [], invoice.approvalHistory || [])
    return {
      ...invoice,
      agreementVersion,
      agreementTermsSnapshot: serverAgreementSnapshot,
      adjustments,
      approvalHistory,
      createdAt: previous?.createdAt || at,
      createdBy: previous?.createdBy || actorId,
      updatedAt: businessChanged ? at : previous?.updatedAt || at,
      updatedBy: businessChanged ? actorId : previous?.updatedBy || actorId,
    }
  })

  return { ...nextWorkspace, workspaceData: { ...nextData, Invoices: invoices } }
}
