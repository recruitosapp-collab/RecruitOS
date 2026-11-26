const MAX_RECORDS = 10_000
const ISSUED_STATUSES = new Set(['Sent', 'Partially Paid', 'Paid', 'Overdue', 'Credited'])
const ALLOWED_STATUSES = new Set(['Draft', 'Pending Approval', 'Approved', ...ISSUED_STATUSES])

function text(value) {
  return value == null ? '' : String(value).trim()
}

function minorUnits(value) {
  if (value == null || value === '') return null
  const raw = String(value).trim()
  if (!/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]{1,2})?$/.test(raw)) return null
  const numeric = Number(raw)
  if (!Number.isFinite(numeric)) return null
  const minor = Math.round(numeric * 100)
  if (!Number.isSafeInteger(minor) || Math.abs(numeric * 100 - minor) > 1e-7) return null
  return minor
}

function issueCounts(items) {
  const counts = new Map()
  for (const code of items) counts.set(code, (counts.get(code) || 0) + 1)
  return [...counts.entries()].sort(([left], [right]) => left.localeCompare(right))
    .map(([code, count]) => ({ code, count }))
}

/**
 * Dry-runs the proposed invoice/payment relational cutover against one tenant's
 * workspace snapshot and normalized payment rows. It returns counts and issue
 * codes only; no client names, invoice numbers or document data are returned.
 */
export function inspectInvoiceRegistry({ workspace, payments = [], allocations = [] } = {}) {
  const blockers = []
  const warnings = []
  const addBlocker = (code) => blockers.push(code)
  const addWarning = (code) => warnings.push(code)
  const invoices = workspace?.workspaceData?.Invoices

  if (!Array.isArray(invoices)) {
    return {
      ready: false,
      invoiceCount: 0,
      paymentCount: Array.isArray(payments) ? payments.length : 0,
      allocationCount: Array.isArray(allocations) ? allocations.length : 0,
      blockers: [{ code: 'workspace_invoice_register_invalid', count: 1 }],
      warnings: [],
    }
  }
  if (!Array.isArray(payments) || !Array.isArray(allocations)) {
    return {
      ready: false,
      invoiceCount: invoices.length,
      paymentCount: 0,
      allocationCount: 0,
      blockers: [{ code: 'normalized_payment_rows_invalid', count: 1 }],
      warnings: [],
    }
  }
  if (invoices.length > MAX_RECORDS || payments.length > MAX_RECORDS || allocations.length > MAX_RECORDS * 50) {
    return {
      ready: false,
      invoiceCount: invoices.length,
      paymentCount: payments.length,
      allocationCount: allocations.length,
      blockers: [{ code: 'registry_record_limit_exceeded', count: 1 }],
      warnings: [],
    }
  }

  const invoiceById = new Map()
  const invoiceIds = new Set()
  const invoiceNumbers = new Set()
  const clientNamesById = new Map()
  const clientIdsByName = new Map()

  for (const invoice of invoices) {
    if (!invoice || typeof invoice !== 'object' || Array.isArray(invoice)) {
      addBlocker('invoice_row_invalid')
      continue
    }

    const id = text(invoice.id)
    const number = text(invoice.invoice)
    const clientId = text(invoice.clientId)
    const clientName = text(invoice.client)
    const currency = text(invoice.currency).toUpperCase()
    const status = text(invoice.status)
    const amount = minorUnits(invoice.amount)

    if (!id || id.length > 120) addBlocker('invoice_id_missing_or_invalid')
    else if (invoiceIds.has(id)) addBlocker('invoice_id_duplicate')
    else {
      invoiceIds.add(id)
      invoiceById.set(id, invoice)
    }

    if (!number || number.length > 120) addBlocker('invoice_number_missing_or_invalid')
    else {
      const key = number.toLocaleLowerCase('en-US')
      if (invoiceNumbers.has(key)) addBlocker('invoice_number_duplicate')
      invoiceNumbers.add(key)
    }

    if (!clientName || clientName.length > 200) addBlocker('invoice_client_snapshot_missing')
    if (!clientId) addWarning('invoice_client_id_requires_manual_mapping')
    else {
      const normalizedName = clientName.toLocaleLowerCase('en-US')
      const priorName = clientNamesById.get(clientId)
      if (priorName && priorName !== normalizedName) addWarning('client_id_conflicting_names')
      else if (normalizedName) clientNamesById.set(clientId, normalizedName)
    }

    if (!currency || !/^[A-Z]{3}$/.test(currency)) addBlocker('invoice_currency_invalid')
    if (!ALLOWED_STATUSES.has(status)) addBlocker('invoice_status_invalid')
    if (amount == null || amount < 0 || (ISSUED_STATUSES.has(status) && amount <= 0)) {
      addBlocker('invoice_amount_invalid')
    }

    if (ISSUED_STATUSES.has(status)) {
      for (const field of ['subtotal', 'gstAmount', 'tdsAmount']) {
        const value = minorUnits(invoice[field])
        if (value == null || value < 0) addBlocker('issued_invoice_tax_snapshot_incomplete')
      }
    }

    if (clientName) {
      const key = clientName.toLocaleLowerCase('en-US')
      if (!clientIdsByName.has(key)) clientIdsByName.set(key, new Set())
      if (clientId) clientIdsByName.get(key).add(clientId)
    }
  }

  for (const ids of clientIdsByName.values()) {
    if (ids.size > 1) addWarning('client_name_has_multiple_legacy_ids')
  }

  const paymentById = new Map()
  for (const payment of payments) {
    const id = text(payment?.payment_id ?? payment?.paymentId)
    const amount = Number(payment?.amount_minor ?? payment?.amountMinor)
    const currency = text(payment?.currency).toUpperCase()
    const status = text(payment?.status)
    if (!id || paymentById.has(id)) {
      addBlocker('payment_id_missing_or_duplicate')
      continue
    }
    if (!Number.isSafeInteger(amount) || amount <= 0) addBlocker('payment_amount_minor_invalid')
    if (!/^[A-Z]{3}$/.test(currency)) addBlocker('payment_currency_invalid')
    if (!['Recorded', 'Voided'].includes(status)) addBlocker('payment_status_invalid')
    paymentById.set(id, payment)
  }

  const allocationTotals = new Map()
  const allocationPairs = new Set()
  for (const allocation of allocations) {
    const paymentId = text(allocation?.payment_id ?? allocation?.paymentId)
    const invoiceId = text(allocation?.invoice_id ?? allocation?.invoiceId)
    const amount = Number(allocation?.amount_minor ?? allocation?.amountMinor)
    const pair = paymentId + '\u0000' + invoiceId
    const payment = paymentById.get(paymentId)
    const invoice = invoiceById.get(invoiceId)

    if (!payment) addBlocker('allocation_payment_missing')
    if (!invoice) addBlocker('allocation_invoice_missing')
    if (!paymentId || !invoiceId || allocationPairs.has(pair)) addBlocker('allocation_identity_invalid_or_duplicate')
    allocationPairs.add(pair)
    if (!Number.isSafeInteger(amount) || amount <= 0) addBlocker('allocation_amount_minor_invalid')

    if (payment && invoice) {
      const paymentCurrency = text(payment.currency).toUpperCase()
      const invoiceCurrency = text(invoice.currency).toUpperCase()
      if (paymentCurrency !== invoiceCurrency) addBlocker('allocation_currency_mismatch')

      const paymentClientId = text(payment.client_id ?? payment.clientId)
      const invoiceClientId = text(invoice.clientId)
      if (paymentClientId && invoiceClientId && paymentClientId !== invoiceClientId) {
        addBlocker('allocation_client_mismatch')
      }

      const snapshotNumber = text(allocation.invoice_number_snapshot ?? allocation.invoiceNumberSnapshot)
      if (snapshotNumber && snapshotNumber !== text(invoice.invoice)) {
        addBlocker('allocation_invoice_number_mismatch')
      }
    }

    allocationTotals.set(paymentId, (allocationTotals.get(paymentId) || 0) + (Number.isSafeInteger(amount) ? amount : 0))
  }

  for (const [paymentId, payment] of paymentById) {
    const expected = Number(payment.amount_minor ?? payment.amountMinor)
    const actual = allocationTotals.get(paymentId) || 0
    if (!actual) addBlocker('payment_without_allocations')
    else if (actual !== expected) addBlocker('payment_allocation_total_mismatch')
  }

  return {
    ready: blockers.length === 0,
    invoiceCount: invoices.length,
    paymentCount: payments.length,
    allocationCount: allocations.length,
    blockers: issueCounts(blockers),
    warnings: issueCounts(warnings),
  }
}
