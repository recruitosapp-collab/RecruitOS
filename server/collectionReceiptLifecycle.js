const paymentMethods = new Set(['Bank Transfer', 'UPI', 'Cheque', 'Cash', 'Other'])
const referenceRequiredMethods = new Set(['Bank Transfer', 'UPI', 'Cheque'])
const financialFields = ['invoice', 'client', 'received', 'receivedDate', 'paymentReference', 'paymentMethod', 'invoiceId', 'clientId', 'currency', 'allocations', 'receiptDocumentId']
const followUpFields = ['followUpDate', 'followUpOwner', 'followUpNote']

const idOf = (record) => record?.id == null ? '' : String(record.id)
const changed = (before, after) => JSON.stringify(before ?? null) !== JSON.stringify(after ?? null)
const near = (actual, expected) => Math.abs(Number(actual) - expected) <= 0.01
const finiteAmount = (value) => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value))
const validMoney = (value) => finiteAmount(value) && Number(value) > 0 && Math.abs(Number(value) * 100 - Math.round(Number(value) * 100)) <= 1e-7

function validDate(value) {
  const text = String(value || '').trim()
  if (!/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/.test(text)) return false
  const date = new Date(text.length === 10 ? text + 'T00:00:00.000Z' : text)
  return !Number.isNaN(date.getTime()) && (text.length !== 10 || date.toISOString().slice(0, 10) === text)
}

function invoiceGross(invoice) {
  const base = Number(invoice?.amount) || 0
  const adjustments = Array.isArray(invoice?.adjustments) ? invoice.adjustments : []
  return Math.max(0, base + adjustments.reduce((sum, note) => sum + (note?.status === 'Issued'
    ? (note.kind === 'Debit' ? 1 : -1) * (Number(note.amount) || 0)
    : 0), 0))
}

function resolveInvoice(receipt, invoicesById, invoices) {
  const invoiceId = idOf({ id: receipt?.invoiceId })
  const byId = invoiceId ? invoicesById.get(invoiceId) : null
  if (invoiceId && !byId) return null
  const byNumber = receipt?.invoice ? invoices.find((item) => String(item.invoice || '').trim() === String(receipt.invoice).trim()) : null
  if (byId && byNumber && idOf(byId) !== idOf(byNumber)) return null
  return byId || byNumber || null
}

function allocationEntries(receipt, invoicesById, invoices) {
  if (Array.isArray(receipt?.allocations)) {
    return receipt.allocations.map((allocation) => {
      const invoiceId = idOf({ id: allocation?.invoiceId })
      const invoice = invoiceId ? invoicesById.get(invoiceId) : null
      return { allocation, invoice }
    })
  }
  const invoice = resolveInvoice(receipt, invoicesById, invoices)
  return invoice ? [{ allocation: { invoiceId: idOf(invoice), invoice: invoice.invoice, amount: Number(receipt.received) || 0 }, invoice }] : []
}

function receiptAmountForInvoice(receipt, invoice) {
  if (!receipt || receipt.voidedAt || receipt.status === 'Voided') return 0
  const invoiceId = idOf(invoice)
  if (Array.isArray(receipt.allocations)) {
    return receipt.allocations.reduce((sum, allocation) => {
      const matches = String(allocation?.invoiceId || '') === invoiceId
        || (!allocation?.invoiceId && String(allocation?.invoice || '').trim() === String(invoice?.invoice || '').trim())
      return sum + (matches ? Number(allocation.amount) || 0 : 0)
    }, 0)
  }
  const matches = String(receipt.invoiceId || '') === invoiceId
    || (!receipt.invoiceId && String(receipt.invoice || '').trim() === String(invoice?.invoice || '').trim())
  return matches ? Number(receipt.received) || 0 : 0
}

function receiptReferencesInvoice(receipt, invoice) {
  if (Array.isArray(receipt?.allocations)) {
    return receipt.allocations.some((allocation) => String(allocation?.invoiceId || '') === idOf(invoice)
      || String(allocation?.invoice || '').trim() === String(invoice?.invoice || '').trim())
  }
  return String(receipt?.invoiceId || '') === idOf(invoice)
    || String(receipt?.invoice || '').trim() === String(invoice?.invoice || '').trim()
}

function isVoiding(receipt, previous) {
  return Boolean(previous && !previous.voidedAt && String(receipt?.voidReason || '').trim())
}

export function validateCollectionReceipts({ collections = [], previousCollections = [], invoices = [], previousInvoices = [] } = {}) {
  if (!Array.isArray(collections) || !Array.isArray(previousCollections) || !Array.isArray(invoices) || !Array.isArray(previousInvoices)) {
    return 'Collection records are invalid.'
  }

  const invoiceById = new Map(invoices.map((invoice) => [idOf(invoice), invoice]))
  const currentInvoiceIds = new Set(invoices.map(idOf))
  const previousById = new Map(previousCollections.filter((item) => idOf(item)).map((item) => [idOf(item), item]))
  const nextById = new Map()
  for (const receipt of collections) {
    const id = idOf(receipt)
    if (!id) return 'Every payment receipt needs a record ID.'
    if (nextById.has(id)) return 'Payment receipt record IDs must be unique.'
    nextById.set(id, receipt)
  }

  for (const previous of previousCollections) {
    const id = idOf(previous)
    if (id && !nextById.has(id)) return 'Payment receipts cannot be deleted. Void a receipt with a reason to preserve its audit history.'
  }

  for (const previousInvoice of previousInvoices) {
    if (currentInvoiceIds.has(idOf(previousInvoice))) continue
    if (previousCollections.some((receipt) => receiptReferencesInvoice(receipt, previousInvoice))) {
      return 'Invoice ' + (previousInvoice.invoice || idOf(previousInvoice)) + ' cannot be removed while payment receipt history exists.'
    }
  }

  const touchedInvoiceIds = new Set()
  const previousInvoiceById = new Map(previousInvoices.map((invoice) => [idOf(invoice), invoice]))
  for (const invoice of invoices) {
    const previousInvoice = previousInvoiceById.get(idOf(invoice))
    if (previousInvoice && Math.abs(invoiceGross(previousInvoice) - invoiceGross(invoice)) > 0.01) touchedInvoiceIds.add(idOf(invoice))
  }

  for (const receipt of collections) {
    const id = idOf(receipt)
    const previous = previousById.get(id) || null
    if (previous && !changed(previous, receipt)) continue
    if (previous?.voidedAt) return 'Voided payment receipts are immutable.'
    const voiding = isVoiding(receipt, previous)
    const allocationMode = Array.isArray(receipt.allocations)
    if (receipt.voidedAt && !previous?.voidedAt && !voiding) return 'Payment receipts must be voided through the reason-based void action.'
    if (!previous && (receipt.voidedAt || receipt.voidedBy || receipt.status === 'Voided' || receipt.voidReason)) {
      return 'A new payment receipt cannot be created in a voided state.'
    }

    if (previous) {
      const changedFinancialField = financialFields.find((field) => changed(previous[field], receipt[field]))
      if (changedFinancialField) return 'Recorded payment details (' + changedFinancialField + ') cannot be edited. Void the receipt with a reason and record a corrected payment.'
      if (previous.voidReason && !voiding && changed(previous.voidReason, receipt.voidReason)) return 'A payment receipt void reason cannot be changed.'
    }

    let linkedEntries = []
    if (allocationMode) {
      if (!receipt.allocations.length || receipt.allocations.length > 50) return 'A split payment must contain between 1 and 50 invoice allocations.'
      const seenInvoiceIds = new Set()
      let allocationTotal = 0
      let firstInvoice = null
      for (const entry of allocationEntries(receipt, invoiceById, invoices)) {
        const allocation = entry.allocation
        const invoice = entry.invoice
        const invoiceId = idOf({ id: allocation?.invoiceId })
        if (!invoiceId || !invoice) return 'Every payment allocation must reference an existing invoice by ID.'
        if (seenInvoiceIds.has(invoiceId)) return 'A payment can allocate to each invoice only once.'
        seenInvoiceIds.add(invoiceId)
        if (allocation.invoice && String(allocation.invoice).trim() !== String(invoice.invoice || '').trim()) return 'Payment allocation invoice number does not match its invoice ID.'
        if (!validMoney(allocation.amount)) return 'Each invoice allocation must be positive and limited to two decimal places.'
        if (!['Sent', 'Partially Paid', 'Overdue', 'Paid'].includes(invoice.status)) return 'Only issued invoices with an outstanding balance can receive payment allocations.'
        if (firstInvoice && ((firstInvoice.clientId && invoice.clientId && String(firstInvoice.clientId) !== String(invoice.clientId))
          || ((!firstInvoice.clientId || !invoice.clientId) && String(firstInvoice.client || '').trim().toLowerCase() !== String(invoice.client || '').trim().toLowerCase()))) {
          return 'A single payment can only be allocated to invoices for the same client.'
        }
        if (firstInvoice && String(firstInvoice.currency || '').toUpperCase() !== String(invoice.currency || '').toUpperCase()) {
          return 'A single payment cannot mix invoice currencies.'
        }
        if (!firstInvoice) firstInvoice = invoice
        allocationTotal += Number(allocation.amount)
        linkedEntries.push({ allocation, invoice })
      }
      if (Math.abs(allocationTotal - Number(receipt.received)) > 1e-7) return 'The sum of invoice allocations must exactly equal the payment amount.'
      if (!finiteAmount(receipt.amount) || Math.abs(Number(receipt.amount) - Number(receipt.received)) > 1e-7) return 'The payment amount must match the total allocated amount.'
      if (String(receipt.client || '').trim().toLowerCase() !== String(firstInvoice.client || '').trim().toLowerCase()) return 'Payment client does not match the allocated invoices.'
      if (receipt.clientId && firstInvoice.clientId && String(receipt.clientId) !== String(firstInvoice.clientId)) return 'Payment client ID does not match the allocated invoices.'
      if (receipt.currency && firstInvoice.currency && String(receipt.currency).toUpperCase() !== String(firstInvoice.currency).toUpperCase()) return 'Payment currency does not match the allocated invoices.'
      if (linkedEntries.length === 1) {
        if (receipt.invoiceId && String(receipt.invoiceId) !== idOf(firstInvoice)) return 'Payment invoice ID does not match its allocation.'
        if (receipt.invoice && String(receipt.invoice).trim() !== String(firstInvoice.invoice || '').trim()) return 'Payment invoice number does not match its allocation.'
      } else if (receipt.invoiceId) {
        return 'A payment allocated to multiple invoices cannot have a single invoice ID.'
      }
    } else {
      const invoice = resolveInvoice(receipt, invoiceById, invoices)
      if (!invoice) return 'Collection ' + (receipt.invoice || id) + ' must link to an existing invoice using its matching invoice ID and number.'
      if (receipt.invoiceId && String(receipt.invoiceId) !== idOf(invoice)) return 'Payment receipt invoice ID does not match the selected invoice.'
      if (String(receipt.invoice || '').trim() !== String(invoice.invoice || '').trim()) return 'Payment receipt invoice number does not match the selected invoice.'
      if (String(receipt.client || '').trim().toLowerCase() !== String(invoice.client || '').trim().toLowerCase()) return 'Payment receipt client does not match the selected invoice.'
      if (receipt.clientId && invoice.clientId && String(receipt.clientId) !== String(invoice.clientId)) return 'Payment receipt client ID does not match the selected invoice.'
      if (receipt.currency && invoice.currency && String(receipt.currency).toUpperCase() !== String(invoice.currency).toUpperCase()) return 'Payment receipt currency does not match the selected invoice.'
      linkedEntries = [{ allocation: { invoiceId: idOf(invoice), invoice: invoice.invoice, amount: Number(receipt.received) || 0 }, invoice }]
    }

    if (!previous || voiding) {
      const receivedAmount = Number(receipt.received)
      if (!validMoney(receipt.received)) return 'Payment receipt amounts must be positive and limited to two decimal places.'
      if (!validDate(receipt.receivedDate)) return 'Payment receipt date must be a valid calendar date or ISO timestamp.'
      if (!paymentMethods.has(receipt.paymentMethod)) return 'Choose a supported payment method for the receipt.'
      if (referenceRequiredMethods.has(receipt.paymentMethod) && !String(receipt.paymentReference || '').trim()) {
        return 'Bank transfer, UPI and cheque receipts require a payment reference.'
      }
      if (String(receipt.paymentReference || '').trim().length > 120) return 'Payment reference cannot exceed 120 characters.'
      if (!allocationMode && !previous && !receipt.invoiceId) return 'New payment receipts must use an invoice record ID.'
      if (!allocationMode && !previous && (!finiteAmount(receipt.amount) || !near(receipt.amount, invoiceGross(linkedEntries[0].invoice)))) return 'Receipt invoice amount must match the current adjusted invoice total.'
      if (!allocationMode && !previous && linkedEntries[0].invoice.dueDate && receipt.dueDate && String(receipt.dueDate) !== String(linkedEntries[0].invoice.dueDate)) return 'Receipt due date must match the selected invoice.'
      if (!previous && linkedEntries.some(({ invoice }) => !['Sent', 'Partially Paid', 'Overdue', 'Paid'].includes(invoice.status))) return 'Only issued invoices can receive a new payment.'
      if (!allocationMode && !previous && receivedAmount > invoiceGross(linkedEntries[0].invoice) + 1e-7) return 'Payment receipt exceeds the adjusted invoice total.'
    }

    if (receipt.followUpDate && !validDate(receipt.followUpDate)) return 'Collection follow-up date must be a valid calendar date.'
    if (String(receipt.followUpOwner || '').length > 120) return 'Collection follow-up owner cannot exceed 120 characters.'
    if (String(receipt.followUpNote || '').length > 1000) return 'Collection follow-up note cannot exceed 1,000 characters.'
    if (voiding) {
      const reason = String(receipt.voidReason || '').trim()
      if (reason.length < 8 || reason.length > 500) return 'A payment receipt void reason must contain 8–500 characters.'
    }

    const reference = String(receipt.paymentReference || '').trim().toLowerCase()
    if ((!previous || changed(previous.paymentReference, receipt.paymentReference)) && reference) {
      const duplicate = collections.some((other) => {
        if (idOf(other) === id || other.voidedAt || isVoiding(other, previousById.get(idOf(other)))) return false
        const sameClient = String(other.clientId || '').trim() && String(receipt.clientId || '').trim()
          ? String(other.clientId) === String(receipt.clientId)
          : String(other.client || '').trim().toLowerCase() === String(receipt.client || '').trim().toLowerCase()
        const overlapsInvoice = linkedEntries.some(({ invoice }) => receiptReferencesInvoice(other, invoice))
        return sameClient && (allocationMode || Array.isArray(other.allocations) ? true : overlapsInvoice)
          && String(other.paymentReference || '').trim().toLowerCase() === reference
      })
      if (duplicate) return allocationMode
        ? 'This payment reference is already recorded for the selected client.'
        : 'This payment reference is already recorded against the selected invoice.'
    }

    for (const { invoice } of linkedEntries) touchedInvoiceIds.add(idOf(invoice))
  }

  const willBeVoided = new Set(collections.filter((receipt) => isVoiding(receipt, previousById.get(idOf(receipt)))).map(idOf))
  for (const invoiceId of touchedInvoiceIds) {
    const invoice = invoiceById.get(invoiceId)
    if (!invoice) continue
    const received = collections
      .filter((receipt) => !willBeVoided.has(idOf(receipt)))
      .reduce((sum, receipt) => sum + receiptAmountForInvoice(receipt, invoice), 0)
    if (received > invoiceGross(invoice) + 1e-7) return 'Receipts exceed the remaining gross value on invoice ' + invoice.invoice + '.'
  }

  return ''
}

function receiptChanges(previous, next) {
  return [...new Set([...financialFields, ...followUpFields])].filter((field) => changed(previous?.[field], next?.[field]))
}

function invoiceCollectionStatus(invoice, received, today) {
  const gross = invoiceGross(invoice)
  if (gross > 0 && received >= gross - 1e-7) return 'Paid'
  if (received > 0) return 'Partially Paid'
  if (invoice.status === 'Credited' || invoice.status === 'Cancelled' || invoice.status === 'Draft' || invoice.status === 'Approved') return invoice.status
  return invoice.dueDate && String(invoice.dueDate) < today ? 'Overdue' : 'Sent'
}

function receiptCollectionStatus(invoice, received, today) {
  const gross = invoiceGross(invoice)
  if (gross > 0 && received >= gross - 1e-7) return 'Collected'
  if (received > 0) return 'Partial'
  return invoice.dueDate && String(invoice.dueDate) < today ? 'Overdue' : 'Pending'
}

function linkedInvoiceIds(receipt, invoices) {
  const byId = new Map(invoices.map((invoice) => [idOf(invoice), invoice]))
  return [...new Set(allocationEntries(receipt, byId, invoices).map(({ invoice }) => idOf(invoice)).filter(Boolean))]
}

export function applyCollectionAudit(nextWorkspace, previousWorkspace, actor, at = new Date().toISOString()) {
  const nextData = nextWorkspace?.workspaceData || {}
  const previousData = previousWorkspace?.workspaceData || {}
  const previousCollections = Array.isArray(previousData.Collections) ? previousData.Collections : []
  const previousById = new Map(previousCollections.filter((item) => idOf(item)).map((item) => [idOf(item), item]))
  const actorId = String(actor?.id || '')
  const today = String(at).slice(0, 10)
  const affectedInvoiceIds = new Set()
  const currentInvoices = Array.isArray(nextData.Invoices) ? nextData.Invoices : []
  const previousInvoiceById = new Map((Array.isArray(previousData.Invoices) ? previousData.Invoices : []).map((invoice) => [idOf(invoice), invoice]))
  const invoiceByIdForReceipt = new Map(currentInvoices.map((invoice) => [idOf(invoice), invoice]))

  for (const invoice of currentInvoices) {
    const previousInvoice = previousInvoiceById.get(idOf(invoice))
    if (previousInvoice && (Math.abs(invoiceGross(previousInvoice) - invoiceGross(invoice)) > 0.01 || String(previousInvoice.dueDate || '') !== String(invoice.dueDate || ''))) {
      affectedInvoiceIds.add(idOf(invoice))
    }
  }

  const collections = (Array.isArray(nextData.Collections) ? nextData.Collections : []).map((receipt) => {
    const id = idOf(receipt)
    const previous = previousById.get(id) || null
    const voiding = isVoiding(receipt, previous)
    const ids = linkedInvoiceIds(receipt, currentInvoices)
    const linkedInvoice = !Array.isArray(receipt.allocations)
      ? invoiceByIdForReceipt.get(String(receipt.invoiceId || '')) || currentInvoices.find((item) => String(item.invoice || '') === String(receipt.invoice || ''))
      : null
    const invoiceSnapshot = linkedInvoice ? { amount: invoiceGross(linkedInvoice), dueDate: linkedInvoice.dueDate || receipt.dueDate || '' } : {}

    if (!previous) {
      ids.forEach((invoiceId) => affectedInvoiceIds.add(invoiceId))
      return {
        ...receipt,
        ...invoiceSnapshot,
        createdAt: at,
        createdBy: actorId,
        updatedAt: at,
        updatedBy: actorId,
        voidedAt: '',
        voidedBy: '',
        voidReason: '',
        history: [{ at, by: actorId, action: 'recorded', changes: ['payment recorded'] }],
      }
    }

    const changes = receiptChanges(previous, receipt)
    const history = Array.isArray(previous.history) ? previous.history : []
    const base = {
      ...receipt,
      ...invoiceSnapshot,
      status: previous.status || receipt.status,
      createdAt: previous.createdAt || '',
      createdBy: previous.createdBy || '',
      voidedAt: previous.voidedAt || '',
      voidedBy: previous.voidedBy || '',
      history,
    }
    if (previous.voidedAt) return { ...base, amount: previous.amount, dueDate: previous.dueDate, status: 'Voided', voidReason: previous.voidReason || '' }
    if (voiding) {
      ids.forEach((invoiceId) => affectedInvoiceIds.add(invoiceId))
      return {
        ...base,
        status: 'Voided',
        voidReason: String(receipt.voidReason || '').trim(),
        voidedAt: at,
        voidedBy: actorId,
        updatedAt: at,
        updatedBy: actorId,
        history: [...history, { at, by: actorId, action: 'voided', changes: ['voidReason'], reason: String(receipt.voidReason || '').trim() }],
      }
    }
    if (changes.length) {
      ids.forEach((invoiceId) => affectedInvoiceIds.add(invoiceId))
      return {
        ...base,
        updatedAt: at,
        updatedBy: actorId,
        history: [...history, { at, by: actorId, action: 'updated', changes }],
      }
    }
    return {
      ...base,
      updatedAt: previous.updatedAt || '',
      updatedBy: previous.updatedBy || '',
      voidReason: previous.voidReason || '',
    }
  })

  const invoices = currentInvoices.map((invoice) => {
    const invoiceId = idOf(invoice)
    if (!affectedInvoiceIds.has(invoiceId)) return invoice
    const received = collections.reduce((sum, receipt) => sum + receiptAmountForInvoice(receipt, invoice), 0)
    return { ...invoice, status: invoiceCollectionStatus(invoice, received, today) }
  })

  const invoiceById = new Map(invoices.map((invoice) => [idOf(invoice), invoice]))
  const reconciledCollections = collections.map((receipt) => {
    if (receipt.voidedAt) return { ...receipt, status: 'Voided' }
    if (Array.isArray(receipt.allocations)) {
      const allocationInvoices = receipt.allocations.map((allocation) => invoiceById.get(String(allocation.invoiceId || ''))).filter(Boolean)
      const allPaid = allocationInvoices.length === receipt.allocations.length && allocationInvoices.length > 0 && allocationInvoices.every((invoice) => invoice.status === 'Paid')
      return { ...receipt, status: allPaid ? 'Collected' : 'Partial' }
    }
    const invoice = invoiceById.get(String(receipt.invoiceId || '')) || invoices.find((item) => String(item.invoice || '') === String(receipt.invoice || ''))
    if (!invoice || !affectedInvoiceIds.has(idOf(invoice))) return receipt
    const received = collections.reduce((sum, item) => sum + receiptAmountForInvoice(item, invoice), 0)
    return { ...receipt, status: receiptCollectionStatus(invoice, received, today) }
  })

  return { ...nextWorkspace, workspaceData: { ...nextData, Collections: reconciledCollections, Invoices: invoices } }
}
