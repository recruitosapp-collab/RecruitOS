import { validateAgreementInvoice } from './agreementInvoiceValidation.js'

const invoiceStatuses = new Set(['Draft', 'Pending Approval', 'Approved', 'Sent', 'Partially Paid', 'Overdue', 'Paid', 'Credited'])
const adjustmentStatuses = new Set(['Draft', 'Pending Approval', 'Approved', 'Issued'])

const finiteAmount = (value) => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value))
const rounded = (value) => Math.round((value + Number.EPSILON) * 100) / 100
const near = (actual, expected) => Math.abs(Number(actual) - expected) <= 0.01
const idOf = (record) => record?.id == null ? '' : String(record.id)
const changed = (before, after) => JSON.stringify(before ?? null) !== JSON.stringify(after ?? null)

function invoiceGross(invoice) {
  const base = Number(invoice.amount) || 0
  return Math.max(0, base + (invoice.adjustments || []).reduce((sum, note) => note.status === 'Issued' ? sum + (note.kind === 'Debit' ? 1 : -1) * (Number(note.amount) || 0) : sum, 0))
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

  if (['subtotal', 'gstAmount', 'tdsAmount'].some((field) => invoice[field] !== undefined)) {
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
    let issuedCredits = 0
    let issuedDebits = 0
    for (const note of invoice.adjustments) {
      if (!note || !['Credit', 'Debit'].includes(note.kind) || !adjustmentStatuses.has(note.status) || !finiteAmount(note.amount) || Number(note.amount) <= 0 || !String(note.reason || '').trim()) return `Invoice ${label} has an invalid credit or debit note.`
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
      if (note.status === 'Issued') {
        if (note.kind === 'Credit') issuedCredits += Number(note.amount)
        else issuedDebits += Number(note.amount)
      }
    }
    if (issuedCredits > Number(invoice.amount) + issuedDebits + 0.01) return `Issued credit notes exceed the available value on invoice ${label}.`
  }
  const agreementError = validateAgreementInvoice(invoice, workspace, previousInvoice)
  if (agreementError) return agreementError
  return ''
}

export function validateFinanceWorkspace(nextWorkspace, previousWorkspace = null) {
  const nextData = nextWorkspace?.workspaceData || {}
  const previousData = previousWorkspace?.workspaceData || {}
  const invoices = Array.isArray(nextData.Invoices) ? nextData.Invoices : []
  const previousInvoices = Array.isArray(previousData.Invoices) ? previousData.Invoices : []
  const invoiceById = new Map(invoices.map((invoice) => [idOf(invoice), invoice]))
  const previousInvoiceById = new Map(previousInvoices.map((invoice) => [idOf(invoice), invoice]))

  for (const invoice of invoices) {
    const previous = previousInvoiceById.get(idOf(invoice))
    if (!previous || changed(previous, invoice)) {
      const error = validateInvoice(invoice, invoices, nextWorkspace, previous)
      if (error) return error
    }
  }

  const collections = Array.isArray(nextData.Collections) ? nextData.Collections : []
  const previousCollections = Array.isArray(previousData.Collections) ? previousData.Collections : []
  const nextById = new Map(collections.map((receipt) => [idOf(receipt), receipt]))
  const previousById = new Map(previousCollections.map((receipt) => [idOf(receipt), receipt]))
  const touchedInvoiceIds = new Set()

  for (const receipt of collections) {
    const previous = previousById.get(idOf(receipt))
    if (previous && !changed(previous, receipt)) continue
    if (!finiteAmount(receipt.received) || Number(receipt.received) < 0) return 'Collection amounts must be valid, non-negative numbers.'
    const invoice = receipt.invoiceId ? invoiceById.get(String(receipt.invoiceId)) : invoices.find((item) => String(item.invoice) === String(receipt.invoice))
    if (!invoice) return `Collection ${receipt.invoice || idOf(receipt)} must link to an existing invoice.`
    touchedInvoiceIds.add(idOf(invoice))
  }
  for (const receipt of previousCollections) {
    if (!nextById.has(idOf(receipt))) {
      const invoice = receipt.invoiceId ? invoiceById.get(String(receipt.invoiceId)) : invoices.find((item) => String(item.invoice) === String(receipt.invoice))
      if (invoice) touchedInvoiceIds.add(idOf(invoice))
    }
  }

  for (const invoiceId of touchedInvoiceIds) {
    const invoice = invoiceById.get(invoiceId)
    if (!invoice) continue
    const received = collections.filter((receipt) => receipt.invoiceId ? String(receipt.invoiceId) === invoiceId : String(receipt.invoice) === String(invoice.invoice)).reduce((sum, receipt) => sum + Number(receipt.received || 0), 0)
    if (received > invoiceGross(invoice) + 0.01) return `Receipts exceed the remaining gross value on invoice ${invoice.invoice}.`
  }
  return ''
}
